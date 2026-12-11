import { mustBeAuthenticated } from '#~/services/auth.js';
import suggestSymbols from '#~/services/suggestSymbols.js';

const suggestSymbolsFor = async (request, response) => {
  await mustBeAuthenticated(request.currentUser);
  const query = String(request.body['query'] || '').trim().slice(0, 200);
  if (!query) {
    response.validation(['Nothing to search for']);
  } else {
    response.success({ symbols: await suggestSymbols(query) });
  }
};

export default { suggestSymbols: suggestSymbolsFor };
