import table from './table';
import aliases from './aliases';

const wordsOf = (text) => text.toLowerCase().split(/[\s,]+/).filter(Boolean);

const aliasByChar = new Map(aliases.map(([char, phrases, ascii], rank) => [char, { phrases: phrases.split(', '), ascii, rank }]));

const symbols = table.map(([char, name, extraWords], order) => {
  const alias = aliasByChar.get(char);
  return {
    char,
    name,
    phrases:    alias ? alias.phrases : [],
    aliasWords: alias ? wordsOf(alias.phrases.join(' ')) : [],
    nameWords:  wordsOf(`${name} ${extraWords}`),
    ascii:      alias && alias.ascii ? alias.ascii.toLowerCase().split(' ') : [],
    rank:       alias ? alias.rank : aliases.length + order
  };
});

const tokenScore = (symbol, token) => {
  if (symbol.aliasWords.includes(token)) {
    return 30;
  } else if (symbol.nameWords.includes(token)) {
    return 25;
  } else if (symbol.aliasWords.some((word) => word.startsWith(token))) {
    return 20;
  } else if (symbol.nameWords.some((word) => word.startsWith(token))) {
    return 10;
  } else if (symbol.ascii.some((ascii) => ascii.startsWith(token))) {
    return 10;
  } else {
    return 0;
  }
};

const scoreOf = (symbol, rawQuery, query, tokens) => {
  if (symbol.char === rawQuery) {
    return 1000;
  } else if (symbol.ascii.includes(query)) {
    return 900;
  } else {
    const tokenScores = tokens.map((token) => tokenScore(symbol, token));
    if (tokenScores.includes(0)) return 0;
    const ifWholePhrase = symbol.phrases.includes(query) || symbol.name === query;
    return tokenScores.reduce((sum, score) => sum + score, 0) + (ifWholePhrase ? 100 : 0);
  }
};

const fillerWords = ['a', 'an', 'the', 'of', 'for', 'to', 'in', 'is', 'as', 'by', 'on', 'it', 'with', 'that', 'which', 'like', 'looks', 'symbol', 'sign', 'letter', 'denoting', 'denotes', 'meaning', 'means', 'used', 'written'];

const bestFirst = (a, b) => b.score - a.score || a.symbol.rank - b.symbol.rank;

const searchSymbols = (rawQuery, limit = 30) => {
  const query = rawQuery.trim().toLowerCase();
  if (query === '') return [];
  const tokens = wordsOf(query);
  const matchingEveryWord = symbols
    .map((symbol) => ({ symbol, score: scoreOf(symbol, rawQuery.trim(), query, tokens) }))
    .filter(({ score }) => score > 0);
  if (matchingEveryWord.length > 0) {
    return matchingEveryWord.sort(bestFirst).slice(0, limit).map(({ symbol }) => symbol);
  } else {
    const meaningfulTokens = tokens.filter((token) => !fillerWords.includes(token));
    return symbols
      .map((symbol) => {
        const tokenScores = meaningfulTokens.map((token) => tokenScore(symbol, token)).filter((score) => score > 0);
        return { symbol, nOfMatches: tokenScores.length, score: tokenScores.reduce((sum, score) => sum + score, 0) };
      })
      .filter(({ nOfMatches }) => nOfMatches > 0)
      .sort((a, b) => b.nOfMatches - a.nOfMatches || bestFirst(a, b))
      .slice(0, limit)
      .map(({ symbol }) => symbol);
  }
};

const commonSymbols = symbols.filter((symbol) => aliasByChar.has(symbol.char)).sort((a, b) => a.rank - b.rank);

const symbolsByChar = new Map(symbols.map((symbol) => [symbol.char, symbol]));

const nameOf = (char) => (symbolsByChar.has(char) ? symbolsByChar.get(char).name : null);

export default { searchSymbols, commonSymbols, nameOf };
