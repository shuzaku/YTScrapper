const https = require('https');
require('dotenv').config();

/**
 * Retrieves a list of videos from a specified YouTube channel using the YouTube Data API.
 * Fetches both medium and long duration videos, returning them as an array.
 *
 * @param {Object} channel - The channel object containing YouTube channel information.
 * @param {string} channel.youtubeId - The YouTube channel ID to fetch videos from.
 * @param {string[]} [errors] - If given, gets a message for each request that failed,
 *   because a failed request otherwise looks the same as a channel without videos.
 * @returns {Promise<Array>} A promise that resolves to an array of video objects.
 */
function getVideos(channel, errors = []) {
  return new Promise((resolve, reject) => {
    // Get YouTube API key from environment variables
    const youtubeApiKey = process.env.YOUTUBE_API_KEY;
    if (!youtubeApiKey) {
      console.error('ERROR: YOUTUBE_API_KEY must be set in .env file');
      errors.push('YOUTUBE_API_KEY is not set');
      resolve([]);
      return;
    }
    
    const maxResults = 50;
    var routeMedium = `https://www.googleapis.com/youtube/v3/search?key=${youtubeApiKey}&channelId=${channel.youtubeId}&part=snippet,id&order=date&type=video&videoDuration=medium&maxResults=${maxResults}`;
    var routeLong = `https://www.googleapis.com/youtube/v3/search?key=${youtubeApiKey}&channelId=${channel.youtubeId}&part=snippet,id&order=date&type=video&videoDuration=long&maxResults=${maxResults}`;

    function fetchRoute(route) {
      return new Promise((resolveRoute, rejectRoute) => {
        https.get(route, (resp) => {
          // Check HTTP status code
          if (resp.statusCode === 403) {
            let errorData = '';
            resp.on('data', (chunk) => { errorData += chunk; });
            resp.on('end', () => {
              let reason = 'access refused (403)';
              try {
                const parsed = JSON.parse(errorData);
                if (parsed.error && parsed.error.message) reason = parsed.error.message;
                if (parsed.error && (parsed.error.message.includes('quota') || parsed.error.message.includes('quotaExceeded'))) {
                  console.error(`❌ YouTube API Quota Exceeded for channel ${channel.youtubeId}`);
                }
              } catch (e) {}
              errors.push(`YouTube: ${reason}`);
              resolveRoute([]);
            });
            return;
          }
          
          let data = '';
          resp.on('data', (chunk) => {
            data += chunk;
          });
          resp.on('end', () => {
            try {
              const parsed = JSON.parse(data);
              if (parsed.error) {
                const errorCode = parsed.error.code;
                const errorMessage = parsed.error.message || JSON.stringify(parsed.error);
                
                // Check for quota exceeded error
                if (errorCode === 403 && (errorMessage.includes('quota') || errorMessage.includes('quotaExceeded'))) {
                  console.error(`❌ YouTube API Quota Exceeded! Quota resets at midnight Pacific Time.`);
                  console.error(`   Error details: ${errorMessage}`);
                } else if (errorCode === 403) {
                  console.error(`❌ YouTube API Access Forbidden (403): ${errorMessage}`);
                  console.error(`   This might be due to: API key restrictions, quota exceeded, or API not enabled`);
                } else {
                  console.error(`YouTube API Error (${errorCode}): ${errorMessage}`);
                }
                errors.push(`YouTube (${errorCode}): ${errorMessage}`);
                resolveRoute([]); // Return empty array instead of rejecting
              } else {
                resolveRoute(parsed.items || []);
              }
            } catch (err) {
              console.error("Error parsing JSON: " + err.message);
              errors.push(`YouTube sent an unreadable answer (${resp.statusCode})`);
              resolveRoute([]); // Return empty array instead of rejecting
            }
          });
        }).on("error", (err) => {
          console.log("Error: " + err.message);
          errors.push(`YouTube: ${err.message}`);
          rejectRoute(err);
        });
      });
    }

    Promise.all([fetchRoute(routeMedium), fetchRoute(routeLong)])
      .then(([mediumItems, longItems]) => {
        const videos = [...mediumItems, ...longItems];
        console.log(`youtube data retrieved: ${videos.length} found for channel ${channel.youtubeId}`);
        if (videos.length === 0) {
          console.log(`⚠️  No videos found for channel ${channel.name} (${channel.youtubeId})`);
        }
        resolve(videos);
      })
      .catch(err => {
        console.error(`Error fetching videos for channel ${channel.name}:`, err.message);
        resolve([]); // Return empty array instead of rejecting
      });
  });
}

module.exports = { getVideos };