# RAG News Chatbot - Backend

This repository contains the backend service for the RAG-powered News Chatbot. It is built with Node.js and Express.

## Features

-   **RAG Pipeline**: Retrieves context from a vector database (Qdrant) to answer user queries via the Gemini API.
-   **REST API**: Provides endpoints for chatting, fetching chat history, and clearing sessions.
-   [cite_start]**Session Management**: Uses Redis to store chat history for each user session. [cite: 17]

## Setup and Installation

1.  **Clone the repository:**
    ```bash
    git clone <your-backend-repo-url>
    cd rag-news-chatbot-backend
    ```

2.  **Install dependencies:**
    ```bash
    npm install
    ```

3.  **Set up environment variables:**
    Create a `.env` file in the root directory and populate it with your credentials:
    ```env
    PORT=3001
    JINA_API_KEY="your_jina_api_key"
    GEMINI_API_KEY="your_google_gemini_api_key"
    QDRANT_URL="[https://your-qdrant-cluster-url.aws.cloud.qdrant.io:6333](https://your-qdrant-cluster-url.aws.cloud.qdrant.io:6333)"
    QDRANT_API_KEY="your_qdrant_api_key"
    REDIS_URL="redis://default:your-password@your-redis-instance.upstash.io:6379"
    QDRANT_COLLECTION_NAME="news_articles"
    ```

4.  **Run the data ingestion script:**
    This script will fetch ~50 articles from Reuters, embed them using Jina, and store them in your Qdrant collection. This only needs to be run once.
    ```bash
    npm run ingest
    ```

5.  **Start the server:**
    ```bash
    # For development (with auto-reloading)
    npm run dev

    # For production
    npm run start
    ```
    The server will be running at `http://localhost:3001`.

## API Endpoints

-   `POST /api/chat`: Send a message.
    -   Body: `{ "sessionId": "optional-uuid", "message": "Your question?" }`
-   `GET /api/history/:sessionId`: Get the chat history for a session.
-   `DELETE /api/clear/:sessionId`: Clear the chat history for a session.

## [cite_start]Caching & Performance Strategy [cite: 27, 28]

-   [cite_start]**Session Caching**: Chat history for each session is stored in Redis, an in-memory database, which provides extremely fast read/write access. [cite: 17, 27] This avoids hitting a slower disk-based database for every message.
-   **Time-to-Live (TTL)**: In `src/services/ragService.js`, a TTL is set on each Redis session key using `redisClient.expire(key, 3600)`. This automatically purges inactive chat histories after one hour, ensuring the cache doesn't grow indefinitely with stale data.
-   **Cache Warming**: For this application, cache warming (pre-loading data into the cache) is not applicable, as chat sessions are user-initiated and cannot be predicted. The cache is built "on-demand" as users interact with the chatbot.