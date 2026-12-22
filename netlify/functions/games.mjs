import { getStore } from '@netlify/blobs';
import { createGameHandler } from '../../server/gameService.mjs';

export default async function games(request) {
  const blobs = getStore({ name: 'forkwise-games', consistency: 'strong' });
  const store = {
    async get(id) {
      const entry = await blobs.getWithMetadata(id, { type: 'json' });
      return entry ? { value: entry.data, version: entry.etag } : null;
    },
    async put(id, value, version) {
      const result = await blobs.setJSON(id, value, version === null
        ? { onlyIfNew: true } : { onlyIfMatch: version });
      return result.modified;
    },
  };
  return createGameHandler(store)(request);
}
