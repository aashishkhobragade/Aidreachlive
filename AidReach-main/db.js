// ============================================================
// IndexedDB Helper
// ============================================================

let db;

export function openDB() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open('aidreach-db', 1);

        request.onupgradeneeded = () => {
            db = request.result;

            if (!db.objectStoreNames.contains('settings')) {
                db.createObjectStore('settings', { keyPath: 'key' });
            }
        };

        request.onsuccess = () => {
            db = request.result;
            resolve();
        };

        request.onerror = () => reject(request.error);
    });
}



// ---------- SETTINGS ----------
export function saveSetting(key, value) {
    return new Promise(resolve => {
        const tx = db.transaction('settings', 'readwrite');
        tx.objectStore('settings').put({ key, value });
        tx.oncomplete = resolve;
    });
}

export function getSetting(key, def = null) {
    return new Promise(resolve => {
        const tx = db.transaction('settings', 'readonly');
        const req = tx.objectStore('settings').get(key);
        req.onsuccess = () => resolve(req.result?.value ?? def);
    });
}

