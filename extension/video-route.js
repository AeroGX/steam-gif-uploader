// Shared by the upload page and extension worker.
// Store builds before 5.3.6 open Video for *any* steamprofile_video parameter.
// Use a distinct URL for Long Guide, and never guess a mode for an ambiguous URL.
function spVideoMode(href) {
  const {origin, pathname, searchParams} = new URL(href);
  if (origin !== 'https://steamcommunity.com' || pathname !== '/chat/') return '';
  const guides = searchParams.getAll('steamprofile_guide');
  const videos = searchParams.getAll('steamprofile_video');
  if (guides.length) return !videos.length && guides.length === 1 && guides[0] === 'long' ? 'longguide' : '';
  if (videos.length !== 1) return '';
  if (videos[0] === '1' || videos[0] === 'video') return 'video';
  return ['screenshot', 'workshop'].includes(videos[0]) ? videos[0] : '';
}
