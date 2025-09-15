import { GoogleGenerativeAI } from '@google/generative-ai';
import { QdrantClient } from '@qdrant/js-client-rest';
import axios from 'axios';
import { v4 as uuidv4 } from 'uuid';
import redisClient from '../utils/redisClient.js';

// --- INITIALIZE CLIENTS ---
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const qdrantClient = new QdrantClient({
  url: process.env.QDRANT_URL,
  apiKey: process.env.QDRANT_API_KEY,
});

const JINA_API_URL = 'https://api.jina.ai/v1/embeddings';
const COLLECTION_NAME = process.env.QDRANT_COLLECTION_NAME;

// --- EMBEDDING FUNCTION ---
async function getEmbedding(text) {
  try {
    const response = await axios.post(
      JINA_API_URL,
      {
        input: [text],
        model: 'jina-embeddings-v2-base-en',
      },
      {
        headers: {
          Authorization: `Bearer ${process.env.JINA_API_KEY}`,
          'Content-Type': 'application/json',
        },
      }
    );
    return response.data.data[0].embedding;
  } catch (error) {
    console.error('Error getting Jina embedding:', error.response?.data || error.message);
    throw new Error('Failed to get embedding from Jina API.');
  }
}

// --- CORE RAG LOGIC ---
export async function getChatResponse(sessionId, userQuery) {
  // 1. Add user message to Redis history [cite: 17]
  const userMessage = { role: 'user', content: userQuery };
  await redisClient.rPush(`session:${sessionId}`, JSON.stringify(userMessage));

  // 2. Embed the user's query 
  const queryEmbedding = await getEmbedding(userQuery);

  // 3. Retrieve relevant documents from Qdrant [cite: 10, 11]
  const searchResult = await qdrantClient.search(COLLECTION_NAME, {
    vector: queryEmbedding,
    limit: 3, // Retrieve top-3 passages
  });
  const context = searchResult.map((result) => result.payload.content).join('\n\n---\n\n');

  // 4. Call Gemini with context and query 
  const model = genAI.getGenerativeModel({ model: 'gemini-pro' });
  const prompt = `Based on the following news articles, provide a concise answer to the user's question. If the articles don't contain the answer, say that you couldn't find relevant information.\n\nContext:\n${context}\n\nQuestion:\n${userQuery}`;
  
  const result = await model.generateContent(prompt);
  const geminiResponse = await result.response;
  const botReply = geminiResponse.text();

  // 5. Add bot response to Redis history
  const botMessage = { role: 'bot', content: botReply };
  await redisClient.rPush(`session:${sessionId}`, JSON.stringify(botMessage));
  
  // 6. Set TTL for the session history in Redis
  await redisClient.expire(`session:${sessionId}`, 3600); // Expires in 1 hour

  return botReply;
}

// --- SESSION MANAGEMENT FUNCTIONS ---
export async function getSessionHistory(sessionId) {
  const history = await redisClient.lRange(`session:${sessionId}`, 0, -1);
  return history.map((item) => JSON.parse(item));
}

export async function clearSessionHistory(sessionId) {
  await redisClient.del(`session:${sessionId}`);
}