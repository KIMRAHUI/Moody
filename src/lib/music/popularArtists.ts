import { Track } from '@/lib/music/types';

export interface PopularArtist {
  id: string;
  name: string;
  query: string;
  avatarUrl: string;
}

export const POPULAR_ARTISTS: PopularArtist[] = [
  {
    id: 'gdragon',
    name: 'G-DRAGON',
    query: 'G-DRAGON',
    avatarUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/95/98/a0/9598a090-7948-5bf1-a6ac-7fde80d26874/888735955211_Cover.jpg/600x600bb.jpg',
  },
  {
    id: 'iu',
    name: '아이유 (IU)',
    query: '아이유',
    avatarUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music125/v4/6d/2e/c9/6d2ec954-d8d8-b26a-1a8f-def6026815c5/mzi.orccormf.jpg/600x600bb.jpg',
  },
  {
    id: 'akmu',
    name: 'AKMU (악뮤)',
    query: 'AKMU',
    avatarUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music125/v4/e4/a2/80/e4a28015-490b-255a-ff26-aadd6257cfa1/AKMU_DS.jpg/600x600bb.jpg',
  },
  {
    id: 'jannabi',
    name: '잔나비',
    query: '잔나비',
    avatarUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music125/v4/fc/a9/b2/fca9b2d4-b1ed-92e8-2e5f-1838d77cbce7/cover-_NEW.jpg/600x600bb.jpg',
  },
  {
    id: 'aespa',
    name: 'aespa (에스파)',
    query: 'aespa',
    avatarUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/95/98/a0/9598a090-7948-5bf1-a6ac-7fde80d26874/888735955211_Cover.jpg/600x600bb.jpg',
  },
  {
    id: '10cm',
    name: '10cm',
    query: '10cm',
    avatarUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/13/e6/e8/13e6e889-c2a5-95f0-2936-5c3994fb306e/888272134100_Cover.jpg/600x600bb.jpg',
  },
  {
    id: 'lesserafim',
    name: '르세라핌',
    query: 'LE SSERAFIM',
    avatarUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/b8/0c/98/b80c980c-52c6-a180-ff3e-2afaaab75fdd/823375107286_Cover.jpg/600x600bb.jpg',
  },
  {
    id: 'newjeans',
    name: 'NewJeans',
    query: 'NewJeans',
    avatarUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music126/v4/63/e5/e2/63e5e2e4-829b-924d-a1dc-8058a1d69bd4/196922462702_Cover.jpg/600x600bb.jpg',
  },
  {
    id: 'bts',
    name: '방탄소년단 (BTS)',
    query: 'BTS',
    avatarUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music113/v4/da/9d/4b/da9d4ba7-7efa-f4b5-2a69-70322d33eb3f/886447877043.jpg/600x600bb.jpg',
  },
  {
    id: 'blackpink',
    name: 'BLACKPINK',
    query: 'BLACKPINK',
    avatarUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/ee/5e/74/ee5e747e-52e5-458c-e850-0ed3d703b184/8809519880736.jpg/600x600bb.jpg',
  },
  {
    id: 'day6',
    name: 'DAY6 (데이식스)',
    query: 'DAY6',
    avatarUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music116/v4/b2/11/b3/b211b378-5de3-46e4-2344-c5eda8bc8276/738676856637_Cover.jpg/600x600bb.jpg',
  },
  {
    id: 'ive',
    name: 'IVE (아이브)',
    query: 'IVE',
    avatarUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music116/v4/3a/23/b7/3a23b7f4-0b43-df9d-b7e4-14f992443324/197188335663.jpg/600x600bb.jpg',
  },
  {
    id: 'seventeen',
    name: 'SEVENTEEN',
    query: 'SEVENTEEN',
    avatarUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/d5/b1/72/d5b17285-2950-4394-8d49-453ec304ec6c/859712752819_cover.jpg/600x600bb.jpg',
  },
  {
    id: 'riize',
    name: 'RIIZE (라이즈)',
    query: 'RIIZE',
    avatarUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/56/aa/d2/56aad2f8-57d7-ce76-a6ed-447c0d49c7f9/888735955167.jpg/600x600bb.jpg',
  },
  {
    id: 'taeyeon',
    name: '태연 (TAEYEON)',
    query: '태연',
    avatarUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music116/v4/c7/1b/47/c71b47c7-4ea1-4eb9-8825-cbe87f68b6fd/cover.jpg/600x600bb.jpg',
  },
  {
    id: 'ziont',
    name: 'Zion.T (자이언티)',
    query: 'Zion.T',
    avatarUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music126/v4/85/c3/21/85c32109-1153-592d-2fe4-26a348d863a2/8809603542731_Cover.jpg/600x600bb.jpg',
  },
];

export const ARTIST_FALLBACK_TRACKS: Record<string, Track[]> = {
  gdragon: [
    { id: 'gd-1', title: 'POWER', artist: 'G-DRAGON', albumCoverUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/31/5b/4b/315b4b73-aa9b-6d80-efef-e70a6c6a8585/198588824108.jpg/600x600bb.jpg', previewUrl: '' },
    { id: 'gd-2', title: '무제(無題) (Untitled, 2014)', artist: 'G-DRAGON', albumCoverUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/31/5b/4b/315b4b73-aa9b-6d80-efef-e70a6c6a8585/198588824108.jpg/600x600bb.jpg', previewUrl: '' },
  ],
  iu: [
    { id: 'iu-1', title: 'LILAC', artist: '아이유 (IU)', albumCoverUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/be/f3/f1/bef3f15c-60b2-70b9-5282-747d9f7831f2/cover_-_%EC%95%84%EC%9D%B4%EC%9C%A55%EC%B9%99_LILAC.jpg/600x600bb.jpg', previewUrl: '' },
    { id: 'iu-2', title: '밤편지', artist: '아이유 (IU)', albumCoverUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/be/f3/f1/bef3f15c-60b2-70b9-5282-747d9f7831f2/cover_-_%EC%95%84%EC%9D%B4%EC%9C%A55%EC%B9%99_LILAC.jpg/600x600bb.jpg', previewUrl: '' },
  ],
  akmu: [
    { id: 'akmu-1', title: 'Love Lee', artist: 'AKMU (악뮤)', albumCoverUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music116/v4/2c/36/53/2c36531c-b7f9-86c2-4752-947700e34c9c/cover-LoveLee.jpg/600x600bb.jpg', previewUrl: '' },
    { id: 'akmu-2', title: '어떻게 이별까지 사랑하겠어, 날 사랑하는 거지', artist: 'AKMU (악뮤)', albumCoverUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music116/v4/2c/36/53/2c36531c-b7f9-86c2-4752-947700e34c9c/cover-LoveLee.jpg/600x600bb.jpg', previewUrl: '' },
  ],
  jannabi: [
    { id: 'jan-1', title: '주저하는 연인들을 위해', artist: '잔나비', albumCoverUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music113/v4/64/88/ef/6488ef3a-e9fa-20d0-40e1-678531e2ec6f/cover_DK0839.jpg/600x600bb.jpg', previewUrl: '' },
  ],
  aespa: [
    { id: 'aes-1', title: 'Supernova', artist: 'aespa (에스파)', albumCoverUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/c6/77/80/c6778007-e855-4679-b7b5-207038e21e06/cover_KM0018442_1.jpg/600x600bb.jpg', previewUrl: '' },
  ],
  '10cm': [
    { id: '10cm-1', title: '스토커', artist: '10cm', albumCoverUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music114/v4/be/88/44/be88448f-3619-fa84-0a37-567475f4d1e2/cover_3.0.jpg/600x600bb.jpg', previewUrl: '' },
  ],
  lesserafim: [
    { id: 'lsf-1', title: 'EASY', artist: '르세라핌', albumCoverUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music122/v4/58/b0/02/58b00216-95aa-283e-324c-9f687483ef30/cover_EASY.jpg/600x600bb.jpg', previewUrl: '' },
  ],
  newjeans: [
    { id: 'nj-1', title: 'How Sweet', artist: 'NewJeans', albumCoverUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/d1/20/0e/d1200e62-c073-455b-436e-d90060933221/cover_HowSweet.jpg/600x600bb.jpg', previewUrl: '' },
  ],
  bts: [
    { id: 'bts-1', title: 'Dynamite', artist: '방탄소년단 (BTS)', albumCoverUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music125/v4/2e/0f/22/2e0f22ea-5d51-1b9c-4577-45df27d53b2f/cover_BOM.jpg/600x600bb.jpg', previewUrl: '' },
  ],
  blackpink: [
    { id: 'bp-1', title: 'Pink Venom', artist: 'BLACKPINK', albumCoverUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music122/v4/b8/07/ee/b807ee15-bdbe-1f63-0a61-9c36d234e402/cover_BornPink.jpg/600x600bb.jpg', previewUrl: '' },
  ],
  day6: [
    { id: 'day6-1', title: '한 페이지가 될 수 있게', artist: 'DAY6 (데이식스)', albumCoverUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music123/v4/d4/0b/df/d40bdf2a-2895-77ef-5712-40f443cfec91/cover_BookOfUs.jpg/600x600bb.jpg', previewUrl: '' },
  ],
  ive: [
    { id: 'ive-1', title: 'HEYA (해야)', artist: 'IVE (아이브)', albumCoverUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/a5/d8/51/a5d851c0-0382-7476-8806-03c035ee5723/cover_IVE_SWITCH.jpg/600x600bb.jpg', previewUrl: '' },
  ],
  seventeen: [
    { id: 'svt-1', title: 'MAESTRO', artist: 'SEVENTEEN', albumCoverUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/ec/ef/f1/eceff145-c4fb-4b5c-4bc4-94268e370a2f/cover_17ISRIGHTHERE.jpg/600x600bb.jpg', previewUrl: '' },
  ],
  riize: [
    { id: 'riize-1', title: 'Boom Boom Bass', artist: 'RIIZE (라이즈)', albumCoverUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/05/20/0e/05200e47-5d2f-1a98-348d-600x600bb.jpg', previewUrl: '' },
  ],
  taeyeon: [
    { id: 'ty-1', title: 'To. X', artist: '태연 (TAEYEON)', albumCoverUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music116/v4/c7/1b/47/c71b47c7-4ea1-4eb9-8825-cbe87f68b6fd/cover.jpg/600x600bb.jpg', previewUrl: '' },
  ],
  ziont: [
    { id: 'zt-1', title: '양화대교', artist: 'Zion.T (자이언티)', albumCoverUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music114/v4/44/1a/02/441a0210-9118-2023-e578-600x600bb.jpg', previewUrl: '' },
  ],
};
