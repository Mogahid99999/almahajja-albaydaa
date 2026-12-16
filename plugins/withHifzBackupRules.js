const fs = require('node:fs');
const path = require('node:path');
const { withAndroidManifest, withDangerousMod } = require('@expo/config-plugins');

/**
 * Keep the memorization database (files/SQLite, src/hifz/db) out of Android's
 * cloud backup: the server copy is the backup, and an old restored file would
 * sit on top of newer synced data. Everything else is backed up as before.
 * Moving to a new phone by cable (Android 12+) still carries it: that copy is
 * current, and a guest has no other one.
 */
const EXCLUDE = '<exclude domain="file" path="SQLite/" />';
const FILES = {
  // Android 12+
  'hifz_data_extraction_rules.xml': `<?xml version="1.0" encoding="utf-8"?>
<data-extraction-rules>
  <cloud-backup>
    ${EXCLUDE}
  </cloud-backup>
</data-extraction-rules>
`,
  // Android 11 and older
  'hifz_backup_rules.xml': `<?xml version="1.0" encoding="utf-8"?>
<full-backup-content>
  ${EXCLUDE}
</full-backup-content>
`,
};

function withHifzBackupRules(config) {
  config = withAndroidManifest(config, (config) => {
    const app = config.modResults.manifest.application?.[0];
    if (!app) throw new Error('withHifzBackupRules: no <application> in the manifest');
    app.$['android:dataExtractionRules'] = '@xml/hifz_data_extraction_rules';
    app.$['android:fullBackupContent'] = '@xml/hifz_backup_rules';
    return config;
  });
  return withDangerousMod(config, [
    'android',
    (config) => {
      const dir = path.join(config.modRequest.platformProjectRoot, 'app/src/main/res/xml');
      fs.mkdirSync(dir, { recursive: true });
      for (const [name, xml] of Object.entries(FILES)) fs.writeFileSync(path.join(dir, name), xml);
      return config;
    },
  ]);
}

module.exports = withHifzBackupRules;
