import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';

const emptyData = () => ({
  version: 1,
  groups: [],
  members: [],
  sessions: [],
  feed: [],
  nextFeedId: 1,
});

export class JsonStore {
  #data;
  #tail = Promise.resolve();

  constructor(filePath, data) {
    this.filePath = filePath;
    this.#data = data;
  }

  static async open(filePath) {
    let data;
    try {
      data = JSON.parse(await readFile(filePath, 'utf8'));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      data = emptyData();
    }
    if (
      data?.version !== 1 ||
      !Array.isArray(data.groups) ||
      !Array.isArray(data.members) ||
      !Array.isArray(data.sessions) ||
      !Array.isArray(data.feed) ||
      !Number.isSafeInteger(data.nextFeedId)
    ) {
      throw new Error('Invalid or unsupported server data file');
    }
    return new JsonStore(filePath, data);
  }

  async read(callback) {
    await this.#tail;
    return callback(this.#data);
  }

  async mutate(callback) {
    const operation = this.#tail.then(async () => {
      const draft = structuredClone(this.#data);
      const result = callback(draft);
      await mkdir(dirname(this.filePath), { recursive: true });
      const tempPath = `${this.filePath}.${randomUUID()}.tmp`;
      await writeFile(tempPath, `${JSON.stringify(draft, null, 2)}\n`, { mode: 0o600 });
      await rename(tempPath, this.filePath);
      this.#data = draft;
      return result;
    });
    this.#tail = operation.catch(() => {});
    return operation;
  }
}
