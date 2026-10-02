import { NextRequest, NextResponse } from 'next/server';
import { itunesMusicAdapter } from '@/lib/music/itunesAdapter';
import { EmotionLabel, Track } from '@/lib/music/types';
import { isChosungQuery, getChosungSearchQueries } from '@/lib/music/chosungMatcher';

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const query = searchParams.get('query');
  const emotion = searchParams.get('emotion') as EmotionLabel | null;
  const rawLimit = parseInt(searchParams.get('limit') || '10', 10);
  const limit = Number.isNaN(rawLimit) ? 10 : Math.min(Math.max(rawLimit, 1), 25);

  try {
    let tracks: Track[] = [];
    let suggestions: string[] = [];
    let isChosung = false;

    if (query) {
      const trimmedQuery = query.trim();
      if (isChosungQuery(trimmedQuery)) {
        isChosung = true;
        suggestions = getChosungSearchQueries(trimmedQuery);
        
        // 초성에 매핑된 최상위 인기 키워드로 음원 검색
        const primarySearch = suggestions[0] || 'NewJeans';
        tracks = await itunesMusicAdapter.searchTracksByQueryDirect(primarySearch, limit);

        // 만약 1순위 검색 결과가 적은 경우 2, 3순위 키워드 음원 추가 병합
        if (tracks.length < limit && suggestions.length > 1) {
          const secondaryTracks = await itunesMusicAdapter.searchTracksByQueryDirect(suggestions[1], limit - tracks.length);
          const existingIds = new Set(tracks.map((t) => t.id));
          for (const track of secondaryTracks) {
            if (!existingIds.has(track.id)) {
              tracks.push(track);
            }
          }
        }
      } else {
        tracks = await itunesMusicAdapter.searchTracksByQueryDirect(trimmedQuery, limit);
      }
    } else if (emotion) {
      tracks = await itunesMusicAdapter.searchTracksByEmotion(emotion, limit);
    }

    return NextResponse.json({ success: true, tracks, suggestions, isChosung });
  } catch (error) {
    console.error('Search tracks API error:', error);
    return NextResponse.json(
      { success: false, error: '음원 검색 중 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}
