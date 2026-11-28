/** What both storage drivers agree on. */
const PUBLIC = 'public';
const PRIVATE = 'private';

/** A key as it appears in a link: each part encoded, the slashes kept. */
const encodeKey = (key) => String(key).split('/').map(encodeURIComponent).join('/');

module.exports = { PUBLIC, PRIVATE, encodeKey };
