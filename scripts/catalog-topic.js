(function () {
  const slug = location.pathname.split('/').filter(Boolean).pop().replace(/\.html$/, '');
  let subject, topic, career;
  for (const c of window.DATA.carreras) for (const m of c.materias) {
    const match = m.temas.find(t => t.slug === slug);
    if (match) { subject = m; topic = match; career = c; }
  }
  if (!topic) return;
  const byId = id => document.getElementById(id);
  const sections = {categories:'categoriesView', videos:'videosView', material:'pdfsView', tools:'toolsView'};
  function external(item, className) {
    const link = document.createElement('a');
    link.href = item.url; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.className = className;
    const title = document.createElement('p'); title.className = 'topic-card__title'; title.textContent = item.title;
    link.append(title); return link;
  }
  for (const [id, items] of [['pdfList', topic.pdfs], ['toolList', topic.herramientas]]) {
    byId(id).replaceChildren(...(items || []).map(item => external(item, 'topic-card')));
  }
  let videosLoaded = false;
  let categoryTrigger;
  function videos() {
    if (videosLoaded) return;
    videosLoaded = true;
    for (const [index, item] of (topic.videos || []).entries()) {
      const link = external({...item, title:item.title || `${topic.title}: clase ${index + 1}`}, 'video-card');
      const title = link.querySelector('p'); title.className = 'video-card__title';
      const body = document.createElement('div'); body.className = 'video-card__body'; body.append(title); link.append(body);
      const url = new URL(item.url), id = url.searchParams.get('v') || url.pathname.split('/').pop();
      if (/^[\w-]{11}$/.test(id)) {
        const image = document.createElement('img'); image.src = `https://img.youtube.com/vi/${id}/hqdefault.jpg`;
        image.alt = ''; image.loading = 'lazy'; image.width = 480; image.height = 360; link.prepend(image);
      }
      byId('videoList').append(link);
      // Metadata is optional: the working link never waits for this third party.
      fetch('https://noembed.com/embed?url=' + encodeURIComponent(item.url), {signal:AbortSignal.timeout(5000)})
        .then(response => response.ok ? response.json() : null)
        .then(data => { if (data?.title) title.textContent = data.title; }).catch(() => {});
    }
  }
  function show(view, trigger) {
    for (const [key, id] of Object.entries(sections)) byId(id).style.display = key === view ? key === 'categories' ? 'grid' : 'block' : 'none';
    if (view === 'videos') videos();
    if (view !== 'categories') {
      categoryTrigger = trigger;
      const heading = byId(sections[view]).querySelector('h2'); heading.tabIndex = -1; heading.focus({preventScroll:true});
    } else categoryTrigger?.focus({preventScroll:true});
  }
  document.querySelectorAll('[data-resource-view]').forEach(button => button.addEventListener('click', () => show(button.dataset.resourceView, button)));
  const crumbs = byId('breadcrumbs');
  const home = document.createElement('a'); home.href = '../../'; home.textContent = 'Estudiemos';
  const catalog = document.createElement('a'); catalog.href = '../carrera/' + career.slug + '.html'; catalog.textContent = career.title;
  const parent = document.createElement('a'); parent.href = '../materia/' + subject.slug + '.html'; parent.textContent = subject.title;
  crumbs.replaceChildren(home, document.createTextNode(' / '), catalog, document.createTextNode(' / '), parent, document.createTextNode(' / ' + topic.title));
  show('categories');
})();
