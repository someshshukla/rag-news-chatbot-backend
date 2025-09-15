import express from 'express';
import { v4 as uuidv4 } from 'uuid';
import { getChatResponse, getSessionHistory, clearSessionHistory } from '../services/ragService.js';

const router = express.Router();

// Main chat endpoint
router.post('/chat', async (req, res) => {
  try {
    let { sessionId, message } = req.body;

    if (!message) {
      return res.status(400).json({ error: 'Message is required' });
    }

    // Create a new session if one is not provided 
    if (!sessionId) {
      sessionId = uuidv4();
    }

    const response = await getChatResponse(sessionId, message);
    res.json({ reply: response, sessionId });
  } catch (error) {
    console.error('Error in chat endpoint:', error);
    res.status(500).json({ error: 'Failed to get chat response' });
  }
});

// Endpoint to get a session's history [cite: 15]
router.get('/history/:sessionId', async (req, res) => {
  try {
    const { sessionId } = req.params;
    const history = await getSessionHistory(sessionId);
    res.json(history);
  } catch (error) {
    console.error('Error fetching history:', error);
    res.status(500).json({ error: 'Failed to fetch session history' });
  }
});

// Endpoint to clear a session's history [cite: 15]
router.delete('/clear/:sessionId', async (req, res) => {
  try {
    const { sessionId } = req.params;
    await clearSessionHistory(sessionId);
    res.status(200).json({ message: 'Session cleared successfully' });
  } catch (error) {
    console.error('Error clearing session:', error);
    res.status(500).json({ error: 'Failed to clear session' });
  }
});

export default router;