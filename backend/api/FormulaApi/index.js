import { mustBeAuthenticated } from '#~/services/auth.js';
import suggestSymbols from '#~/services/suggestSymbols.js';
import writeLatexFrom from '#~/services/writeLatex.js';

const suggestSymbolsFor = async (request, response) => {
  await mustBeAuthenticated(request.currentUser);
  const query = String(request.body['query'] || '').trim().slice(0, 200);
  if (!query) {
    response.validation(['Nothing to search for']);
  } else {
    response.success({ symbols: await suggestSymbols(query) });
  }
};

const writeLatex = async (request, response) => {
  await mustBeAuthenticated(request.currentUser);
  const description = String(request.body['description'] || '').trim().slice(0, 500);
  const latex = String(request.body['latex'] || '').trim().slice(0, 2000);
  if (!description) {
    response.validation(['Describe the formula first']);
  } else {
    response.success({ latex: await writeLatexFrom({ description, latex }) });
  }
};

export default { suggestSymbols: suggestSymbolsFor, writeLatex };
