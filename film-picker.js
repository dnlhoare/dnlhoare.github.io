(() => {
  const keyName='film-picker-access-key';
  const $=selector=>document.querySelector(selector);
  const grid=$('#filmGrid'), template=$('#filmTemplate');
  let films=[], filter='candidate', busy=false;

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
    return `${Number(film.rt_audience_count).toLocaleString()}${film.rt_count_estimated?' +':''} audience ratings`;
  }
  function meta(film){return [film.release_year,film.runtime?`${film.runtime} min`:null,(film.genres||[]).slice(0,2).join(' · ')].filter(Boolean).join(' · ')||'Film';}
  function render(){
    grid.replaceChildren();
    const counts={candidate:0,shortlist:0,watched:0};for(const film of films)if(counts[film.status]!==undefined)counts[film.status]++;
    $('#candidateCount').textContent=counts.candidate;$('#shortlistCount').textContent=counts.shortlist;$('#watchedCount').textContent=counts.watched;
    document.querySelectorAll('.tab').forEach(tab=>tab.classList.toggle('active',tab.dataset.filter===filter));
    const visible=films.filter(film=>film.status===filter).sort((a,b)=>(b.rank??-1)-(a.rank??-1)||(b.rt_audience_count||0)-(a.rt_audience_count||0));
    $('#emptyState').hidden=visible.length>0;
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
      card.querySelectorAll('.vote-line button').forEach(button=>button.classList.toggle('selected',film.votes?.[button.dataset.person]===button.dataset.vote));
      const statusButton=card.querySelector('[data-action="shortlist"]');
      statusButton.textContent=film.status==='shortlist'?'Move to Discover':'Add to Watch next';
      statusButton.dataset.action=film.status==='shortlist'?'candidate':'shortlist';
      const watched=card.querySelector('.watched-action');watched.hidden=film.status==='watched';
      if(film.status==='watched'){
        const restore=document.createElement('button');restore.className='list-action';restore.dataset.action='shortlist';restore.textContent='Add back to Watch next';card.querySelector('.card-tools').prepend(restore);
      }
      const link=card.querySelector('.rt-link');if(film.rt_url){link.href=film.rt_url;}else{link.hidden=true;}
      card.querySelectorAll('.vote-line button').forEach(button=>button.addEventListener('click',()=>mutate({action:'vote',tmdbId:film.tmdb_id,person:button.dataset.person,vote:button.dataset.vote})));
      card.querySelectorAll('[data-action]').forEach(button=>button.addEventListener('click',()=>mutate({action:'status',tmdbId:film.tmdb_id,status:button.dataset.action})));
      watched.addEventListener('click',()=>mutate({action:'status',tmdbId:film.tmdb_id,status:'watched'}));
      grid.append(card);
    }
    const latest=films.map(f=>f.refreshed_at).filter(Boolean).sort().at(-1);
    $('#syncLabel').textContent=latest?`Scores checked ${new Date(latest.replace(' ','T')+'Z').toLocaleString([], {dateStyle:'medium',timeStyle:'short'})}`:'No refresh yet';
  }
  async function load(){const data=await api();films=data.films||[];showApp();render();}
  async function mutate(body){try{const data=await api('POST',body);if(data.films){films=data.films;render();}}catch(error){message(error.message,true);}}
  function message(text,isError=false){const el=$('#feedback');el.textContent=text;el.classList.toggle('error',isError);}
  async function scan(){if(busy)return;busy=true;const buttons=[$('#scanButton'),$('#emptyScanButton')];buttons.forEach(button=>{button.disabled=true;button.textContent='Checking…';});message('Searching UK streaming picks and checking Rotten Tomatoes…');try{const result=await api('POST',{action:'scan'});await load();message(`${result.updated} films refreshed.${result.rtUnavailable?` RT could not be checked for ${result.rtUnavailable}.`:''}`);}catch(error){message(error.message,true);}finally{busy=false;$('#scanButton').innerHTML='<span aria-hidden="true">↻</span> Refresh picks';$('#scanButton').disabled=false;$('#emptyScanButton').textContent='Refresh picks ↻';$('#emptyScanButton').disabled=false;}}

  $('#loginForm').addEventListener('submit',async event=>{event.preventDefault();sessionStorage.setItem(keyName,$('#accessKey').value);try{await load();}catch(error){$('#loginError').textContent=error.message;}});
  $('#lockButton').addEventListener('click',()=>{sessionStorage.removeItem(keyName);films=[];showLogin();});
  $('#scanButton').addEventListener('click',scan);$('#emptyScanButton').addEventListener('click',scan);
  document.querySelectorAll('.tab').forEach(tab=>tab.addEventListener('click',()=>{filter=tab.dataset.filter;render();}));
  if(token())load().catch(error=>{if(error.message!=='Access denied.')showLogin(error.message);});
})();
