/**
 * Zone Style
 *
 * Which fields of a zone are its look, and how a change to one zone is copied
 * to others. The inspector always writes its whole form to one zone, so the
 * other selected zones get only the fields that really changed. That way,
 * changing the border width of five zones keeps their five colours.
 */
const ZoneStyle = {
    /** What the inspector shows for a zone that does not have the field yet. */
    DEFAULTS: {
        profileId: 'custom', style: 'solid', fillPattern: 'solid', color: '#ffffff',
        fillOpacity: 0.4, borderOpacity: 1, borderWidth: 3,
        patternThickness: 2, patternDensity: 20, patternAngle: 0,
        borderLabelMode: 'none', patternLabelMode: 'none', showLabel: true,
        labelColor: '#ffffff', labelOpacity: 1, labelBgColor: '#000000', labelBgOpacity: 0.7,
        labelFontSize: 14, labelFontFamily: 'rajdhani', labelBold: false, labelItalic: false,
        labelShadow: false, labelRotation: 0
    },
    /** Older fields that repeat a newer one. */
    FOLLOWS: { opacity: 'fillOpacity', labelSize: 'labelFontSize' },

    value(zone, field) {
        const value = field === 'fillOpacity' ? (zone.fillOpacity ?? zone.opacity) : zone[field];
        return value ?? this.DEFAULTS[field];
    },

    /** A project file can hold #AABBCC, and the colour inputs write #aabbcc. */
    isSame(a, b) {
        const plain = value => (/^#[0-9a-f]+$/i.test(value) ? value.toLowerCase() : value);
        return plain(a) === plain(b);
    },

    /** The look of `next` where it differs from `zone`. Choosing a profile sets all of it. */
    changes(zone, next) {
        const fields = Object.keys(this.DEFAULTS).filter(field => field in next);
        const newProfile = 'profileId' in next && next.profileId !== 'custom' && next.profileId !== zone.profileId;
        const changed = newProfile ? fields : fields.filter(field => !this.isSame(next[field], this.value(zone, field)));
        const result = Object.fromEntries(changed.map(field => [field, next[field]]));
        for (const [field, source] of Object.entries(this.FOLLOWS)) {
            if (source in result && field in next) result[field] = next[field];
        }
        return result;
    }
};

window.ZoneStyle = ZoneStyle;
