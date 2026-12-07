// Sélection d'actifs proposés par défaut. N'importe quel autre titre
// reste accessible via la recherche.
export const CATEGORIES = [
  { id: 'etf', label: 'ETF', hint: 'Un panier d’actions en un clic. Idéal pour débuter.' },
  { id: 'fr', label: 'Actions FR', hint: 'Les grandes entreprises du CAC 40.' },
  { id: 'us', label: 'Actions US', hint: 'Les géants de la tech américaine. Cotées en dollars, converties en euros.' },
  { id: 'crypto', label: 'Crypto', hint: 'Ouvert 24 h/24, 7 j/7. Très volatil.' },
  { id: 'commo', label: 'Matières', hint: 'Or et pétrole, via les contrats à terme.' },
];

export const CATALOG = [
  { symbol: 'CW8.PA', name: 'Amundi MSCI World', cat: 'etf' },
  { symbol: 'ESE.PA', name: 'BNP Paribas S&P 500', cat: 'etf' },
  { symbol: 'PANX.PA', name: 'Amundi Nasdaq-100', cat: 'etf' },
  { symbol: 'PAEEM.PA', name: 'Amundi Marchés émergents', cat: 'etf' },
  { symbol: 'IWDA.AS', name: 'iShares Core MSCI World', cat: 'etf' },
  { symbol: 'VUSA.AS', name: 'Vanguard S&P 500', cat: 'etf' },

  { symbol: 'MC.PA', name: 'LVMH', cat: 'fr' },
  { symbol: 'RMS.PA', name: 'Hermès', cat: 'fr' },
  { symbol: 'OR.PA', name: 'L’Oréal', cat: 'fr' },
  { symbol: 'TTE.PA', name: 'TotalEnergies', cat: 'fr' },
  { symbol: 'AIR.PA', name: 'Airbus', cat: 'fr' },
  { symbol: 'SU.PA', name: 'Schneider Electric', cat: 'fr' },
  { symbol: 'SAN.PA', name: 'Sanofi', cat: 'fr' },
  { symbol: 'BNP.PA', name: 'BNP Paribas', cat: 'fr' },

  { symbol: 'AAPL', name: 'Apple', cat: 'us' },
  { symbol: 'MSFT', name: 'Microsoft', cat: 'us' },
  { symbol: 'NVDA', name: 'NVIDIA', cat: 'us' },
  { symbol: 'AMZN', name: 'Amazon', cat: 'us' },
  { symbol: 'GOOGL', name: 'Alphabet', cat: 'us' },
  { symbol: 'META', name: 'Meta', cat: 'us' },
  { symbol: 'TSLA', name: 'Tesla', cat: 'us' },

  { symbol: 'BTC-EUR', name: 'Bitcoin', cat: 'crypto' },
  { symbol: 'ETH-EUR', name: 'Ethereum', cat: 'crypto' },
  { symbol: 'SOL-EUR', name: 'Solana', cat: 'crypto' },

  { symbol: 'GC=F', name: 'Or', cat: 'commo' },
  { symbol: 'BZ=F', name: 'Pétrole Brent', cat: 'commo' },
];

export const TYPE_LABEL = {
  ETF: 'ETF',
  EQUITY: 'Action',
  CRYPTOCURRENCY: 'Crypto',
  MUTUALFUND: 'Fonds',
  FUTURE: 'Matière première',
};

export function catalogName(symbol) {
  return CATALOG.find((c) => c.symbol === symbol)?.name;
}
