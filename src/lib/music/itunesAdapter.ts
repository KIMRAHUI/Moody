import { EmotionLabel, MusicAdapter, Track } from './types';

const EMOTION_KEYWORD_MAP: Record<EmotionLabel, string[]> = {
  happy: ['NewJeans', 'AKMU', '아이유', '에스파', '신나는 K-Pop'],
  sad: ['성시경', '폴킴', '박효신', '김광석', '감성 발라드'],
  angry: ['윤도현', '국카스텐', '자우림', 'K-Rock'],
  neutral: ['잔나비', '데이식스', '이무진', '검정치마', '어쿠스틱'],
  surprise: ['LE SSERAFIM', 'NMIXX', 'K-Pop Dance'],
  fear: ['영화 OST', '어쿠스틱'],
  disgust: ['인디 멜로우', '어쿠스틱'],
};

export const DEFAULT_COVER_FALLBACK =
  'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400"><rect width="400" height="400" fill="%23111111"/><circle cx="200" cy="200" r="160" fill="%231c1c1e" stroke="%23333333" stroke-width="4"/><circle cx="200" cy="200" r="130" fill="none" stroke="%232c2c2e" stroke-width="2"/><circle cx="200" cy="200" r="100" fill="none" stroke="%232c2c2e" stroke-width="2"/><circle cx="200" cy="200" r="70" fill="none" stroke="%232c2c2e" stroke-width="2"/><circle cx="200" cy="200" r="45" fill="%23222222"/><circle cx="200" cy="200" r="15" fill="%23111111"/><path d="M200 40 A160 160 0 0 1 360 200" fill="none" stroke="%23ffffff" stroke-opacity="0.12" stroke-width="14"/></svg>';

export class ITunesMusicAdapter implements MusicAdapter {
  async searchTracksByEmotion(emotion: EmotionLabel, limit: number = 6): Promise<Track[]> {
    const keywords = EMOTION_KEYWORD_MAP[emotion] || EMOTION_KEYWORD_MAP.neutral;
    const randomKeyword = keywords[Math.floor(Math.random() * keywords.length)];
    return this.searchTracksByQuery(randomKeyword, limit);
  }

  async searchTracksByQuery(query: string, limit: number = 10): Promise<Track[]> {
    if (!query.trim()) return [];

    // Client-side execution: route through Next.js backend API to prevent CORS and musics:// protocol redirects
    if (typeof window !== 'undefined') {
      try {
        const response = await fetch(
          `/api/search-tracks?query=${encodeURIComponent(query)}&limit=${limit}`
        );
        if (!response.ok) {
          throw new Error(`API proxy search request failed: ${response.status}`);
        }
        const data = await response.json();
        return data.tracks || [];
      } catch (err) {
        console.error('API proxy search error:', err);
        return [];
      }
    }

    return this.searchTracksByQueryDirect(query, limit);
  }

  async searchTracksByQueryDirect(query: string, limit: number = 10): Promise<Track[]> {
    if (!query.trim()) return [];

    const mapItemToTrack = (item: any): Track => {
      const rawArt = item.artworkUrl100 || item.artworkUrl60 || item.artworkUrl30 || '';
      const albumCoverUrl = rawArt
        ? rawArt.replace(/100x100bb/g, '600x600bb').replace(/100x100/g, '600x600').replace(/60x60/g, '600x600')
        : DEFAULT_COVER_FALLBACK;

      return {
        id: String(item.trackId || item.collectionId || Math.random()),
        title: item.trackName,
        artist: item.artistName,
        albumCoverUrl,
        previewUrl: item.previewUrl,
        genreName: item.primaryGenreName,
        releaseDate: item.releaseDate,
      };
    };

    try {
      // 1. 한국 스토어(country=KR) 기준 1차 검색
      const response = await fetch(
        `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&media=music&entity=song&country=KR&limit=${limit * 2}`,
        {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          },
        }
      );

      if (response.ok) {
        const data = await response.json();
        const rawResults = data.results || [];
        const validTracks = rawResults.filter(
          (item: any) => item.previewUrl && item.trackName && item.artistName
        );

        if (validTracks.length > 0) {
          return validTracks.slice(0, limit).map(mapItemToTrack);
        }
      }

      // 2. 1차 검색 결과가 없을 경우 (글로벌 스토어) 2차 폴백 검색
      const fbResponse = await fetch(
        `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&media=music&entity=song&limit=${limit * 2}`,
        {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          },
        }
      );

      if (fbResponse.ok) {
        const fbData = await fbResponse.json();
        const fbRawResults = fbData.results || [];
        const fbValidTracks = fbRawResults.filter(
          (item: any) => item.previewUrl && item.trackName && item.artistName
        );

        if (fbValidTracks.length > 0) {
          return fbValidTracks.slice(0, limit).map(mapItemToTrack);
        }
      }

      return [];
    } catch (err) {
      console.error('iTunes Direct Search Error:', err);
      return [];
    }
  }
}

export const itunesMusicAdapter = new ITunesMusicAdapter();
