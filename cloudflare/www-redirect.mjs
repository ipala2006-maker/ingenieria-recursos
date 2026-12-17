export default {
  fetch(request) {
    const url = new URL(request.url);
    if (url.hostname !== 'www.estudiemos.ar') return new Response('Not found', {status:404});
    url.protocol = 'https:'; url.hostname = 'estudiemos.ar'; url.port = '';
    return new Response(null, {status:308, headers:{
      Location:url.href, 'Cache-Control':'public, max-age=3600',
      'Referrer-Policy':'no-referrer', 'X-Content-Type-Options':'nosniff'
    }});
  }
};
