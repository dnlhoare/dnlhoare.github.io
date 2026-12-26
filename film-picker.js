(() => {
  const keyName='film-picker-access-key';
  const $=selector=>document.querySelector(selector);
  const grid=$('#filmGrid'), template=$('#filmTemplate');
  let films=[], filter='candidate', busy=false;
  const currentYear=new Date().getFullYear();
  const savedPerson=localStorage.getItem('film-picker-person');
  if(savedPerson==='dan'||savedPerson==='wife')$('#personSelect').value=savedPerson;
  document.body.dataset.person=$('#personSelect').value;
  $('#yearFrom').value=currentYear-2;$('#yearTo').value=currentYear;
  $('#yearFrom').max=currentYear;$('#yearTo').max=currentYear;

  function token(){return sessionStorage.getItem(keyName)||'';}
  async function api(method='GET',body){
    const response=await fetch('/api/films',{method,headers:{'x-film-key':token(),...(body?{'content-type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
    const data=await response.json().catch(()=>({error:'The server returned an unreadable response.'}));
    if(response.status===401){sessionStorage.removeItem(keyName);showLogin('That access key was not accepted.');throw new Error(data.error||'Access denied.');}
    if(!response.ok)throw new Error(data.error||'The film service is unavailable.');
    return data;
  }
  function showLogin(message=''){
    $('#loginPanel').hidden=false;$('#filmApp').hidden=true;$('#scanButton').hidden=true;$('#lockButton').hidden=true;
    $('#loginError').textContent=message;$('#accessKey').value='';
  }
  function showApp(){
    $('#loginPanel').hidden=true;$('#filmApp').hidden=false;$('#scanButton').hidden=false;$('#lockButton').hidden=false;
  }
  function formatCount(film){
    if(film.rt_audience_count==null)return 'Count unavailable';
    return `${Number(film.rt_audience_count).toLocaleString()}${film.rt_count_estimated?'+':''} audience ratings`;
  }
  function meta(film){return [film.release_year,film.runtime?`${film.runtime} min`:null,(film.genres||[]).slice(0,2).join(' · ')].filter(Boolean).join(' · ')||'Film';}
  function candidateMatchesFilters(film){
    let from=Number($('#yearFrom').value)||1900,to=Number($('#yearTo').value)||currentYear;if(from>to)[from,to]=[to,from];
    if(!film.release_year||film.release_year<from||film.release_year>to)return false;
    if(!$('#includeAnimation').checked&&(film.genres||[]).includes('Animation'))return false;
    if(!$('#includeDocumentary').checked&&(film.genres||[]).includes('Documentary'))return false;
    return true;
  }
  function render(){
    document.body.dataset.person=$('#personSelect').value;
    $('meta[name="theme-color"]').content=$('#personSelect').value==='wife'?'#180f17':'#0d1219';
    grid.replaceChildren();
    const counts={candidate:0,shortlist:0,watched:0,dismissed:0,both:0,danInterested:0,wifeInterested:0,danPass:0,wifePass:0};
    for(const film of films){if(counts[film.status]!==undefined)counts[film.status]++;if(film.votes?.dan==='interested')counts.danInterested++;if(film.votes?.wife==='interested')counts.wifeInterested++;if(film.votes?.dan==='pass')counts.danPass++;if(film.votes?.wife==='pass')counts.wifePass++;if(film.votes?.dan==='interested'&&film.votes?.wife==='interested')counts.both++;}
    const candidates=films.filter(film=>film.status==='candidate'&&candidateMatchesFilters(film));
    $('#candidateCount').textContent=candidates.length;$('#shortlistCount').textContent=counts.shortlist;$('#bothCount').textContent=counts.both;$('#danInterestedCount').textContent=counts.danInterested;$('#wifeInterestedCount').textContent=counts.wifeInterested;$('#danPassCount').textContent=counts.danPass;$('#wifePassCount').textContent=counts.wifePass;$('#watchedCount').textContent=counts.watched;
    document.querySelectorAll('.tab').forEach(tab=>tab.classList.toggle('active',tab.dataset.filter===filter));
    let visible;
    if(filter==='candidate')visible=candidates;
    else if(filter==='both')visible=films.filter(film=>film.votes?.dan==='interested'&&film.votes?.wife==='interested');
    else if(filter==='dan-interested')visible=films.filter(film=>film.votes?.dan==='interested');
    else if(filter==='wife-interested')visible=films.filter(film=>film.votes?.wife==='interested');
    else if(filter==='dan-pass')visible=films.filter(film=>film.votes?.dan==='pass');
    else if(filter==='wife-pass')visible=films.filter(film=>film.votes?.wife==='pass');
    else visible=films.filter(film=>film.status===filter);
    visible.sort((a,b)=>(b.rank??-1)-(a.rank??-1)||(b.rt_audience_count||0)-(a.rt_audience_count||0));
    $('#emptyState').hidden=visible.length>0;
    $('#moreFilms').hidden=filter!=='candidate'||visible.length===0;
    for(const film of visible){
      const card=template.content.firstElementChild.cloneNode(true), poster=card.querySelector('.poster-image');
      card.querySelector('h2').textContent=film.title;card.querySelector('.film-meta').textContent=meta(film);
      card.querySelector('.overview').textContent=film.overview||'No synopsis available.';
      card.querySelector('.rank-badge').textContent=film.rank==null?'—':String(film.rank);
      card.querySelector('.suitability').textContent=film.rank==null?'SCORE PENDING':`FIT ${film.rank}`;
      if(film.poster_path){poster.src=`https://image.tmdb.org/t/p/w342${film.poster_path}`;poster.alt=`${film.title} poster`;}
      const providerBox=card.querySelector('.providers');
      (film.providers||[]).forEach(name=>{const tag=document.createElement('span');tag.className='provider';tag.textContent=name;providerBox.append(tag);});
      if(!(film.providers||[]).length){const tag=document.createElement('span');tag.className='provider';tag.textContent='UK streaming';providerBox.append(tag);}
      const audience=card.querySelector('.audience-score');
      audience.querySelector('strong').textContent=film.rt_audience_score==null?'—':`${film.rt_audience_score}%`;
      audience.querySelector('small').textContent=formatCount(film);
      card.querySelector('.critic-score strong').textContent=film.rt_critic_score==null?'—':`${film.rt_critic_score}%`;
      card.querySelector('.tmdb-score strong').textContent=film.tmdb_score==null?'—':`${Math.round(film.tmdb_score*10)}%`;
      card.querySelector('.tmdb-score small').textContent=`${Number(film.tmdb_votes||0).toLocaleString()} votes`;
      card.querySelectorAll('.vote-line button').forEach(button=>{button.classList.toggle('selected',film.votes?.[button.dataset.person]===button.dataset.vote);button.disabled=button.dataset.person!==$('#personSelect').value;});
      const statusButton=card.querySelector('[data-action="shortlist"]');
      statusButton.textContent=film.status==='shortlist'?'Move to Discover':film.status==='dismissed'?'Return to Discover':'Mark interested';
      statusButton.dataset.action=film.status==='shortlist'||film.status==='dismissed'?'candidate':'shortlist';
      const watched=card.querySelector('.watched-action');watched.hidden=film.status==='watched';
      const link=card.querySelector('.rt-link');if(film.rt_url){link.href=film.rt_url;}else{link.hidden=true;}
      card.querySelectorAll('.vote-line button').forEach(button=>button.addEventListener('click',()=>mutate({action:'vote',tmdbId:film.tmdb_id,person:button.dataset.person,vote:button.dataset.vote})));
      card.querySelectorAll('[data-action]').forEach(button=>button.addEventListener('click',()=>mutate({action:'status',tmdbId:film.tmdb_id,status:button.dataset.action})));
      watched.addEventListener('click',()=>mutate({action:'status',tmdbId:film.tmdb_id,status:'watched'}));
      grid.append(card);
    }
    const latest=films.map(f=>f.refreshed_at).filter(Boolean).sort().at(-1);
    $('#syncLabel').textContent=latest?`Scores checked ${new Date(latest.replace(' ','T')+'Z').toLocaleString([], {dateStyle:'medium',timeStyle:'short'})}`:'No refresh yet';
  }
  async function load(){const data=await api();films=data.films||[];$('#loginError').textContent='';showApp();render();}
  async function mutate(body){try{const data=await api('POST',body);if(data.films){films=data.films;render();}}catch(error){message(error.message,true);}}
  function message(text,isError=false){const el=$('#feedback');el.textContent=text;el.classList.toggle('error',isError);}
  async function scan(){if(busy)return;busy=true;const buttons=[$('#scanButton'),$('#emptyScanButton'),$('#moreScanButton')];buttons.forEach(button=>{button.disabled=true;button.textContent='Checking…';});message('Checking recent RT streaming releases, then filling with new UK streaming picks…');try{const result=await api('POST',{action:'scan',yearFrom:Number($('#yearFrom').value),yearTo:Number($('#yearTo').value),includeAnimation:$('#includeAnimation').checked,includeDocumentary:$('#includeDocumentary').checked});await load();message(result.updated?`Added ${result.updated} new films${result.rtPriority?`, including ${result.rtPriority} prioritised from RT new streaming releases`:''}.${result.rtUnavailable?` ${result.rtUnavailable} RT checks were unavailable.`:''}`:'No unseen films matched those filters. Try a wider year range or include more genres.');}catch(error){message(error.message,true);}finally{busy=false;$('#scanButton').innerHTML='<span aria-hidden="true">↻</span> Refresh picks';$('#scanButton').disabled=false;$('#emptyScanButton').textContent='Refresh picks ↻';$('#emptyScanButton').disabled=false;$('#moreScanButton').innerHTML='Find more films <span>↓</span>';$('#moreScanButton').disabled=false;}}

  $('#loginForm').addEventListener('submit',async event=>{event.preventDefault();sessionStorage.setItem(keyName,$('#accessKey').value);try{await load();}catch(error){$('#loginError').textContent=error.message;}});
  $('#lockButton').addEventListener('click',()=>{sessionStorage.removeItem(keyName);films=[];showLogin();});
  $('#scanButton').addEventListener('click',scan);$('#emptyScanButton').addEventListener('click',scan);$('#moreScanButton').addEventListener('click',scan);
  $('#personSelect').addEventListener('change',()=>{localStorage.setItem('film-picker-person',$('#personSelect').value);render();});
  ['#yearFrom','#yearTo','#includeAnimation','#includeDocumentary'].forEach(selector=>$(selector).addEventListener('change',()=>{if(filter==='candidate')render();}));
  document.querySelectorAll('.tab').forEach(tab=>tab.addEventListener('click',()=>{filter=tab.dataset.filter;render();}));
  if(token())load().catch(error=>{if(error.message!=='Access denied.')showLogin(error.message);});
})();
