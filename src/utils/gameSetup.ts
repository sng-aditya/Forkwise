import type { AppScreen, TimeControl } from '../types/chess';

export const TIME_CONTROL_GROUPS: { category: string; items: TimeControl[] }[] = [
  { category: 'Bullet', items: [{ id: 'b10', label: '1+0', initialSeconds: 60, incrementSeconds: 0 },
    { id: 'b11', label: '1+1', initialSeconds: 60, incrementSeconds: 1 }, { id: 'b21', label: '2+1', initialSeconds: 120, incrementSeconds: 1 }] },
  { category: 'Blitz', items: [{ id: 'z30', label: '3+0', initialSeconds: 180, incrementSeconds: 0 },
    { id: 'z32', label: '3+2', initialSeconds: 180, incrementSeconds: 2 }, { id: 'z50', label: '5+0', initialSeconds: 300, incrementSeconds: 0 },
    { id: 'z53', label: '5+3', initialSeconds: 300, incrementSeconds: 3 }] },
  { category: 'Rapid', items: [{ id: 'r100', label: '10+0', initialSeconds: 600, incrementSeconds: 0 },
    { id: 'r105', label: '10+5', initialSeconds: 600, incrementSeconds: 5 }, { id: 'r1510', label: '15+10', initialSeconds: 900, incrementSeconds: 10 }] },
  { category: 'Classical', items: [{ id: 'c300', label: '30+0', initialSeconds: 1800, incrementSeconds: 0 },
    { id: 'c3020', label: '30+20', initialSeconds: 1800, incrementSeconds: 20 }, { id: 'c6030', label: '60+30', initialSeconds: 3600, incrementSeconds: 30 }] },
  { category: 'Other', items: [{ id: 'unlimited', label: 'Unlimited', initialSeconds: 0, incrementSeconds: 0 }] },
];
export const ALL_TIME_CONTROLS = TIME_CONTROL_GROUPS.flatMap(g => g.items);
export const SCREEN_TITLES: Record<AppScreen, string> = {
  landing: 'Home', dashboard: 'My dashboard', analyse: 'Analyse', 'image-analysis': 'Image analysis',
  analysis: 'Analysis workspace', review: 'Game review', report: 'Game report', library: 'Game library',
  openings: 'Opening explorer', performance: 'My performance', weaknesses: 'My weaknesses',
  training: 'Training', puzzles: 'Puzzles', settings: 'Settings', play: 'Play',
  'play-setup': 'Play chess', online: 'Friend game', broadcasts: 'Live broadcasts', about: 'About Us', privacy: 'Privacy Policy', 'not-found': 'Page not found',
};
