/**
 * After the next require you can use process.env to get your secrets
 */
require('now-env')

// Shared with the front end, so these end up in public JavaScript
const publicEnv = ['APP_NAME', 'APP_DESCRIPTION', 'GOOGLE_KEY', 'FACEBOOK_APP_ID']

module.exports = {
  env: Object.fromEntries(publicEnv.map(name => [name, process.env[name] || '']))
}
