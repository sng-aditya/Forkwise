export interface OpeningEntry {
  eco: string;
  moves: string;
  name: string;
}

export const OPENINGS: OpeningEntry[] = [
  { eco: 'C90', moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O', name: 'Ruy Lopez: Morphy Defense' },
  { eco: 'C70', moves: 'e4 e5 Nf3 Nc6 Bb5 a6', name: 'Ruy Lopez: Morphy Defense' },
  { eco: 'C65', moves: 'e4 e5 Nf3 Nc6 Bb5 Nf6', name: 'Ruy Lopez: Berlin Defense' },
  { eco: 'C60', moves: 'e4 e5 Nf3 Nc6 Bb5', name: 'Ruy Lopez' },
  { eco: 'C53', moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3', name: 'Italian Game: Giuoco Piano' },
  { eco: 'C50', moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5', name: 'Italian Game: Giuoco Piano' },
  { eco: 'C57', moves: 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5', name: 'Italian Game: Fried Liver Attack' },
  { eco: 'C55', moves: 'e4 e5 Nf3 Nc6 Bc4 Nf6', name: 'Italian Game: Two Knights Defense' },
  { eco: 'C50', moves: 'e4 e5 Nf3 Nc6 Bc4', name: 'Italian Game' },
  { eco: 'C45', moves: 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4', name: 'Scotch Game' },
  { eco: 'C44', moves: 'e4 e5 Nf3 Nc6 d4', name: 'Scotch Game' },
  { eco: 'C42', moves: 'e4 e5 Nf3 Nf6', name: "Petrov's Defense" },
  { eco: 'C33', moves: 'e4 e5 f4 exf4', name: "King's Gambit Accepted" },
  { eco: 'C30', moves: 'e4 e5 f4', name: "King's Gambit" },
  { eco: 'C25', moves: 'e4 e5 Nc3', name: 'Vienna Game' },
  { eco: 'C20', moves: 'e4 e5', name: "King's Pawn Game" },
  { eco: 'B90', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6', name: 'Sicilian Defense: Najdorf' },
  { eco: 'B32', moves: 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4', name: 'Sicilian Defense: Open' },
  { eco: 'B54', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4', name: 'Sicilian Defense: Open' },
  { eco: 'B22', moves: 'e4 c5 c3', name: 'Sicilian Defense: Alapin Variation' },
  { eco: 'B23', moves: 'e4 c5 Nc3', name: 'Sicilian Defense: Closed' },
  { eco: 'B20', moves: 'e4 c5', name: 'Sicilian Defense' },
  { eco: 'C11', moves: 'e4 e6 d4 d5 Nc3', name: 'French Defense: Classical' },
  { eco: 'C02', moves: 'e4 e6 d4 d5 e5', name: 'French Defense: Advance Variation' },
  { eco: 'C00', moves: 'e4 e6 d4 d5', name: 'French Defense' },
  { eco: 'C00', moves: 'e4 e6', name: 'French Defense' },
  { eco: 'B18', moves: 'e4 c6 d4 d5 Nc3', name: 'Caro-Kann Defense: Classical' },
  { eco: 'B12', moves: 'e4 c6 d4 d5 e5', name: 'Caro-Kann Defense: Advance' },
  { eco: 'B12', moves: 'e4 c6 d4 d5', name: 'Caro-Kann Defense' },
  { eco: 'B10', moves: 'e4 c6', name: 'Caro-Kann Defense' },
  { eco: 'B01', moves: 'e4 d5 exd5 Qxd5', name: 'Scandinavian Defense' },
  { eco: 'B01', moves: 'e4 d5', name: 'Scandinavian Defense' },
  { eco: 'B07', moves: 'e4 d6 d4 Nf6 Nc3 g6', name: 'Pirc Defense' },
  { eco: 'B02', moves: 'e4 Nf6', name: "Alekhine's Defense" },
  { eco: 'B00', moves: 'e4', name: "King's Pawn Opening" },
  { eco: 'D37', moves: 'd4 d5 c4 e6 Nc3 Nf6', name: "Queen's Gambit Declined" },
  { eco: 'D30', moves: 'd4 d5 c4 e6', name: "Queen's Gambit Declined" },
  { eco: 'D10', moves: 'd4 d5 c4 c6', name: 'Slav Defense' },
  { eco: 'D20', moves: 'd4 d5 c4 dxc4', name: "Queen's Gambit Accepted" },
  { eco: 'D06', moves: 'd4 d5 c4', name: "Queen's Gambit" },
  { eco: 'D02', moves: 'd4 d5 Nf3 Nf6 Bf4', name: 'London System' },
  { eco: 'D00', moves: 'd4 d5 Bf4', name: 'London System' },
  { eco: 'D00', moves: 'd4 d5', name: "Queen's Pawn Game" },
  { eco: 'E90', moves: 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6', name: "King's Indian Defense" },
  { eco: 'D80', moves: 'd4 Nf6 c4 g6 Nc3 d5', name: 'Grünfeld Defense' },
  { eco: 'E20', moves: 'd4 Nf6 c4 e6 Nc3 Bb4', name: 'Nimzo-Indian Defense' },
  { eco: 'E12', moves: 'd4 Nf6 c4 e6 Nf3 b6', name: "Queen's Indian Defense" },
  { eco: 'A60', moves: 'd4 Nf6 c4 c5 d5', name: 'Benoni Defense' },
  { eco: 'A50', moves: 'd4 Nf6 c4', name: 'Indian Defense' },
  { eco: 'A80', moves: 'd4 f5', name: 'Dutch Defense' },
  { eco: 'A40', moves: 'd4', name: "Queen's Pawn Opening" },
  { eco: 'A20', moves: 'c4 e5', name: 'English Opening: Reversed Sicilian' },
  { eco: 'A30', moves: 'c4 c5', name: 'English Opening: Symmetrical' },
  { eco: 'A10', moves: 'c4', name: 'English Opening' },
  { eco: 'A09', moves: 'Nf3 d5 c4', name: 'Réti Opening' },
  { eco: 'A04', moves: 'Nf3', name: 'Zukertort Opening' },
  { eco: 'A01', moves: 'b3', name: 'Nimzowitsch-Larsen Attack' },
  { eco: 'A02', moves: 'f4', name: "Bird's Opening" },
];

export function detectOpening(sanMoves: string[]): {
  name: string;
  eco: string;
  bookPlies: number;
} {
  if (sanMoves.length === 0) {
    return { name: 'Starting Position', eco: 'A00', bookPlies: 0 };
  }

  let bestName = 'Unclassified Opening';
  let bestEco = 'A00';
  let bestPlies = 0;

  const joined = sanMoves.join(' ');
  for (const entry of OPENINGS) {
    if (joined === entry.moves || joined.startsWith(entry.moves + ' ')) {
      const len = entry.moves.split(' ').length;
      if (len > bestPlies) {
        bestPlies = len;
        bestName = entry.name;
        bestEco = entry.eco;
      }
    }
  }

  return { name: bestName, eco: bestEco, bookPlies: bestPlies };
}
