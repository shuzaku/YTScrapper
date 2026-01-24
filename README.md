# Fighters Edge - Unified Channel Scraper

A unified scraper application that combines all fighting game channel scrapers into a single project.

## Supported Games

- **2XKO** - 2XKO Pro Replays, Best of 2XKO Replays
- **COTW** (City of the Wolves) - Fatal Fury COTW Pro Replays, Fatal Fury Replays, Wolf FGC
- **GBVR** (Granblue Fantasy Versus: Rising) - GBVSR High Level Replays
- **GGST** (Guilty Gear Strive) - GGST Battle Collection, GGST High Level Gameplay, GGST Replay
- **SF6** (Street Fighter 6) - SF6 High Level Replays, Street Fighter Replays, Stremphoenix, The FGC Place
- **T8** (Tekken 8) - FGC Hub, Tekken 8 Replay Channel, Tekken 8 Replays Telly, Tekken 8 Replays

## Project Structure

```
unified/
├── controller/          # API controllers
├── handler/            # Channel scraper handlers (organized by game)
├── models/             # MongoDB models
├── services/           # Shared services (Channel, Character, Match, Player, Video, Youtube)
├── src/
│   └── app.js         # Main application entry point
├── package.json
├── static.json
└── README.md
```

## Setup

1. Install dependencies:
```bash
npm install
```

2. Create a `.env` file with the following variables:
```
DB_USERNAME=your_mongodb_username
DB_PASSWORD=your_mongodb_password
GAME_ID=your_game_id
PORT=8082
```

3. Start the application:
```bash
npm start
```

## How It Works

The unified application:
- Connects to MongoDB using the connection string from environment variables
- Initializes all channel scrapers for all supported games
- Each handler runs independently, scraping YouTube channels for fighting game content
- Handlers extract match information, player names, characters, and video metadata
- Data is stored in MongoDB for use by the Fighters Edge platform

## Handlers

All handlers are located in the `handler/` directory and are automatically initialized when the application starts. Each handler:
- Fetches videos from specific YouTube channels
- Parses video titles to extract match information
- Identifies players and characters
- Stores match data in the database

## Services

Shared services provide common functionality:
- **ChannelService**: Manages channel information and last update timestamps
- **CharacterService**: Handles character lookups and identification
- **MatchService**: Manages match data storage
- **PlayerService**: Handles player lookups and identification
- **VideoService**: Manages video data
- **YoutubeService**: Fetches videos from YouTube API

## Notes

- The application uses `nodemon` for development, which automatically restarts on file changes
- All handlers run concurrently once the MongoDB connection is established
- Error handling is implemented to prevent one handler failure from affecting others
# YTScrapper
