#!/bin/bash
# Setup script for Active Citizen Bot on macOS

echo "Setting up Active Citizen Bot..."

# Check if Node.js is installed
if ! command -v node &> /dev/null; then
    echo "❌ Node.js not found. Please install from https://nodejs.org/"
    exit 1
fi

echo "✅ Node.js: $(node --version)"

# Install dependencies
echo "Installing dependencies..."
npm install

# Download Chrome for Puppeteer
echo "Downloading Chrome for Puppeteer..."
npx puppeteer browsers install chrome

echo ""
echo "✅ Setup complete!"
echo ""
echo "To run the bot:"
echo "  npm start"
echo ""
echo "To configure, edit config.json"
