// This script is run once to populate the Qdrant vector database.
import axios from 'axios';
import { parseString } from 'xml2js';
import { parse } from 'node-html-parser';
import { QdrantClient } from '@qdrant/js-client-rest';
import { v4 as uuidv4 } from 'uuid';
import dotenv from 'dotenv';

dotenv.config();

// --- CONFIGURATION ---
const REUTERS_SITEMAP_URL = 'https://www.reuters.com/arc/outboundfeeds/sitemap-index/?outputType=xml'; // 
const ARTICLES_TO_INGEST = 50; // Ingest ~50 news articles [cite: 8]
const CHUNK_SIZE = 500; // Chunk size in characters
const COLLECTION_NAME = process.env.QDRANT_COLLECTION_NAME;
const JINA_API_URL = 'https://api.jina.ai/v1/embeddings';

// --- CLIENTS ---
const qdrantClient = new QdrantClient({
  url: process.env.QDRANT_URL,
  apiKey: process.env.QDRANT_API_KEY,
});

// --- HELPER FUNCTIONS ---
async function getEmbedding(text) {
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
}

function chunkText(text, size) {
  const chunks = [];
  for (let i = 0; i < text.length; i += size) {
    chunks.push(text.substring(i, i + size));
  }
  return chunks;
}

// --- MAIN INGESTION LOGIC ---
async function main() {
  console.log('Starting ingestion process...');

  // 1. Ensure Qdrant collection exists
  const collections = await qdrantClient.getCollections();
  const collectionExists = collections.collections.some(c => c.name === COLLECTION_NAME);

  if (!collectionExists) {
    console.log(`Collection "${COLLECTION_NAME}" does not exist. Creating...`);
    await qdrantClient.createCollection(COLLECTION_NAME, {
      vectors: {
        size: 768, // Dimension for jina-embeddings-v2-base-en
        distance: 'Cosine',
      },
    });
    console.log('Collection created.');
  } else {
    console.log(`Collection "${COLLECTION_NAME}" already exists.`);
  }

  // 2. Fetch article URLs from Reuters sitemap
  console.log('Fetching sitemap index...');
  const sitemapIndexResponse = await axios.get(REUTERS_SITEMAP_URL);
  let articleUrls = [];

  parseString(sitemapIndexResponse.data, async (err, result) => {
    if (err) throw err;
    const sitemapUrl = result.sitemapindex.sitemap[0].loc[0];
    console.log(`Fetching articles from sitemap: ${sitemapUrl}`);
    const sitemapResponse = await axios.get(sitemapUrl);
    parseString(sitemapResponse.data, (err, sitemap) => {
      if (err) throw err;
      articleUrls = sitemap.urlset.url.slice(0, ARTICLES_TO_INGEST).map(u => u.loc[0]);
    });
  });
  
  // Wait for parsing to complete
  await new Promise(resolve => setTimeout(resolve, 3000));
  
  console.log(`Found ${articleUrls.length} articles to process.`);

  // 3. Scrape, chunk, embed, and store each article
  let totalChunks = 0;
  for (const url of articleUrls) {
    try {
      console.log(`Processing: ${url}`);
      const { data: html } = await axios.get(url);
      const root = parse(html);
      
      // Simple scraping logic (may need adjustment for different sites)
      const articleText = Array.from(root.querySelectorAll('p')).map(p => p.innerText).join(' ');

      if (!articleText) {
        console.log(` - No content found, skipping.`);
        continue;
      }

      const chunks = chunkText(articleText, CHUNK_SIZE);
      const points = [];

      for (const chunk of chunks) {
        const embedding = await getEmbedding(chunk);
        points.push({
          id: uuidv4(),
          vector: embedding,
          payload: { content: chunk, source: url },
        });
        totalChunks++;
      }
      
      if (points.length > 0) {
        await qdrantClient.upsert(COLLECTION_NAME, {
          wait: true,
          points: points,
        });
        console.log(` - Stored ${points.length} chunks.`);
      }

    } catch (error) {
      console.error(` - Failed to process ${url}:`, error.message);
    }
  }
  
  console.log(`\nIngestion complete! Total chunks stored: ${totalChunks}`);
}

main().catch(console.error);