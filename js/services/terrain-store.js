/**
 * Terrain Store
 *
 * Keeps each map's height map in the browser database, like its calibration,
 * so it comes back when the map is opened again. A height map is far too large
 * for the project file or localStorage. Losing the store only means importing
 * the file again, so a failure here never stops the editor.
 */
class TerrainStore {
    static get NAME() { return 'armoze-terrain'; }

    open() {
        this.database ||= new Promise((resolve, reject) => {
            const request = indexedDB.open(TerrainStore.NAME, 1);
            request.onupgradeneeded = () => request.result.createObjectStore('maps');
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
        return this.database;
    }

    async run(mode, task) {
        const database = await this.open();
        return new Promise((resolve, reject) => {
            const transaction = database.transaction('maps', mode);
            const request = task(transaction.objectStore('maps'));
            transaction.oncomplete = () => resolve(request.result);
            transaction.onerror = transaction.onabort = () => reject(transaction.error);
        });
    }

    /** @returns {Promise<{name: string, map: HeightMap}|null>} */
    async load(key) {
        const saved = await this.run('readonly', store => store.get(key));
        if (!saved || saved.data?.length !== saved.cols * saved.rows) return null;
        return { name: saved.name, map: new HeightMap(saved.cols, saved.rows, saved.data, saved.world) };
    }

    save(key, { name, map }) {
        const { cols, rows, data, world } = map;
        return this.run('readwrite', store => store.put({ name, cols, rows, data, world }, key));
    }

    remove(key) {
        return this.run('readwrite', store => store.delete(key));
    }
}

window.TerrainStore = TerrainStore;
