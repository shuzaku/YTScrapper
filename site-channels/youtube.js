// Reads YouTube. A channel's latest uploads cost 2 quota units, a search costs
// 100, and the daily allowance is 10,000 for everything using the key.

const API = 'https://www.googleapis.com/youtube/v3';

async function get(path, params) {
  if (!process.env.YOUTUBE_API_KEY) throw new Error('YOUTUBE_API_KEY is not set');
  const query = new URLSearchParams({ ...params, key: process.env.YOUTUBE_API_KEY });
  const response = await fetch(`${API}/${path}?${query}`, { signal: AbortSignal.timeout(30000) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`YouTube: ${(data.error && data.error.message) || response.status}`);
  return data.items || [];
}

function toSeconds(duration) {
  const [, d, h, m, s] = String(duration).match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/) || [];
  return Number(d || 0) * 86400 + Number(h || 0) * 3600 + Number(m || 0) * 60 + Number(s || 0);
}

async function latestUploads(channelId) {
  // Every channel's uploads playlist has the channel's own id with UU for UC.
  const listed = await get('playlistItems', {
    part: 'contentDetails', playlistId: channelId.replace(/^UC/, 'UU'), maxResults: 50,
  });
  const ids = listed.map((item) => item.contentDetails.videoId);
  return videoDetails(ids);
}

// Up to 50 videos with their full descriptions, for 1 unit.
async function videoDetails(ids) {
  if (!ids.length) return [];
  const videos = await get('videos', { part: 'snippet,contentDetails,statistics', id: ids.join() });
  return videos
    .filter((v) => v.snippet.liveBroadcastContent === 'none') // not live or upcoming
    .map((v) => ({
      id: v.id,
      title: v.snippet.title,
      description: v.snippet.description,
      channelId: v.snippet.channelId,
      channelTitle: v.snippet.channelTitle,
      publishedAt: new Date(v.snippet.publishedAt),
      views: Number((v.statistics || {}).viewCount || 0),
      seconds: toSeconds(v.contentDetails.duration),
    }));
}

async function searchVideos({ query, since, duration = 'any' }) {
  const items = await get('search', {
    part: 'snippet', type: 'video', maxResults: 50, q: query, videoDuration: duration,
    videoEmbeddable: 'true', publishedAfter: since.toISOString(),
  });
  return items.map((item) => ({ id: item.id.videoId, channelId: item.snippet.channelId }));
}

module.exports = { latestUploads, videoDetails, searchVideos };
