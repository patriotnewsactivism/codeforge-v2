#!/usr/bin/env bash
set -euo pipefail

echo "🚀 CodeForge V2 — Setting up..."

# Check for Node.js
if ! command -v node &> /dev/null; then
  echo "❌ Node.js is required. Install it from https://nodejs.org"
  exit 1
fi

echo "✓ Node.js $(node -v)"

# Install dependencies
echo ""
echo "📦 Installing dependencies..."
npm ci

# Set up environment
echo ""
if [ ! -f .env.local ]; then
  cp .env.example .env.local
  echo "✓ Created .env.local from .env.example"
  echo ""
  echo "⚠️  Edit .env.local and add your API keys:"
  echo "   - DEEPSEEK_API_KEY (or another AI key)"
  echo "   - RESEND_API_KEY (for auth emails)"
  echo ""
else
  echo "✓ .env.local already exists"
fi

# Next steps
echo ""
echo "🔧 Backend: start the Docker stack (api + web):"
echo "   docker compose -f docker-compose.prod.yml up -d --build"
echo "   Or run the backend locally: node server/server.js"
echo "   Then start the Vite dev server: npm run dev"
