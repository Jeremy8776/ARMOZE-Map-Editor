/**
 * History Manager Module
 * Handles undo/redo functionality and history state management
 *
 * Contract: history[0] is the state before any edit (see reset), and every
 * later entry is the state AFTER one finished edit. history[historyIndex] is
 * therefore always what is on screen. Never save before making a change.
 */
class HistoryManager {
    /**
     * Create a new HistoryManager
     * @param {Function} getZonesCallback - Function to get current zones state
     * @param {Function} setZonesCallback - Function to set zones state
     */
    constructor(getZonesCallback, setZonesCallback) {
        this.getZones = getZonesCallback;
        this.setZones = setZonesCallback;
        this.history = [];
        this.historyIndex = -1;
        this.maxHistory = 50;

        // Callbacks
        this.onHistoryChanged = null;
    }

    /**
     * Get the current history array
     * @returns {Array} The history array
     */
    getHistory() {
        return this.history;
    }

    /**
     * Get the current history index
     * @returns {number} The current history index
     */
    getHistoryIndex() {
        return this.historyIndex;
    }

    /**
     * Set the history state (used when switching tabs)
     * @param {Array} history - History array
     * @param {number} historyIndex - Current history index
     */
    setHistory(history, historyIndex) {
        this.history = [...history];
        this.historyIndex = historyIndex;
    }

    /** Start a new history with the current state as its baseline. */
    reset() {
        this.history = [Utils.deepClone(this.getZones())];
        this.historyIndex = 0;
        this.notifyHistoryChanged();
    }

    /**
     * Record the state after a finished edit.
     * @returns {boolean} false when nothing changed since the last entry
     */
    saveHistory() {
        const current = this.getZones();
        if (this.historyIndex >= 0 && HistoryManager.isSameState(current, this.history[this.historyIndex])) {
            return false;
        }

        // Remove any redo states (states after current index)
        this.history = this.history.slice(0, this.historyIndex + 1);

        this.history.push(Utils.deepClone(current));

        // Limit history size
        if (this.history.length > this.maxHistory) {
            this.history.shift();
        } else {
            this.historyIndex++;
        }

        this.notifyHistoryChanged();
        return true;
    }

    /** Compares by value. A missing key and an undefined value are the same. */
    static isSameState(a, b) {
        if (Object.is(a, b)) return true;
        if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
        if (Array.isArray(a) !== Array.isArray(b)) return false;
        if (Array.isArray(a) && a.length !== b.length) return false;
        const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
        for (const key of keys) {
            if (!HistoryManager.isSameState(a[key], b[key])) return false;
        }
        return true;
    }

    /**
     * Check if undo is available
     * @returns {boolean} True if can undo
     */
    canUndo() {
        return this.historyIndex > 0;
    }

    /**
     * Check if redo is available
     * @returns {boolean} True if can redo
     */
    canRedo() {
        return this.historyIndex < this.history.length - 1;
    }

    /**
     * Undo the last action
     * @returns {boolean} True if undo was performed
     */
    undo() {
        if (!this.canUndo()) return false;

        this.historyIndex--;
        const state = Utils.deepClone(this.history[this.historyIndex]);
        this.setZones(state);
        this.notifyHistoryChanged();
        return true;
    }

    /**
     * Redo the last undone action
     * @returns {boolean} True if redo was performed
     */
    redo() {
        if (!this.canRedo()) return false;

        this.historyIndex++;
        const state = Utils.deepClone(this.history[this.historyIndex]);
        this.setZones(state);
        this.notifyHistoryChanged();
        return true;
    }

    /**
     * Clear all history
     */
    clear() {
        this.history = [];
        this.historyIndex = -1;
        this.notifyHistoryChanged();
    }

    /**
     * Notify listeners of history change
     */
    notifyHistoryChanged() {
        if (this.onHistoryChanged) {
            this.onHistoryChanged();
        }
    }
}

// Export for use in other modules
window.HistoryManager = HistoryManager;
