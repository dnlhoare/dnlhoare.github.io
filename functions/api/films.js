const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});
const cleanText=value=>String(value||'').replace(/<[^>]*>/g,' ').replace(/&amp;/g,'&').replace(/&#39;|&apos;/g,"'").replace(/&quot;/g,'"').replace(/&nbsp;/g,' ').replace(/\s+/g,' ').trim();
const parseCount=value=>{const match=String(value||'').replace(/,/g,'').match(/(\d+)\s*(k)?\s*(\+)?/i);if(!match)return {count:null,estimated:false};return {count:Number(match[1])*(match[2]?1000:1),estimated:Boolean(match[3]||match[2])};};
function rtData(html){
  const text=cleanText(html);
  const audience=text.match(/(\d{1,3})%\s*Popcornmeter/i);
  const critic=text.match(/(\d{1,3})%\s*Tomatometer/i);
  const audienceAt=audience?text.indexOf(audience[0]):-1;
  const afterAudience=audienceAt>=0?text.slice(audienceAt,audienceAt+180):'';
  const countMatch=afterAudience.match(/([\d,]+\+?\s*(?:k\+?)?)\s*(?:Verified\s+)?Ratings?/i);
  const parsed=parseCount(countMatch?.[1]);
  const duration=text.match(/\bRuntime\s+(?:(\d+)\s*h(?:ours?)?\s*(?:(\d+)\s*m(?:in(?:utes?)?)?)?|(\d+)\s*m(?:in(?:utes?)?)?)/i);
  const runtime=duration?(Number(duration[1]||0)*60+Number(duration[2]||duration[3]||0)):null;
  return {audience:audience?Number(audience[1]):null,critic:critic?Number(critic[1]):null,count:parsed.count,countEstimated:parsed.estimated,runtime};
}
function titleSlug(title,year){return `${title} ${year||''}`.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();}
const genreNames={28:'Action',12:'Adventure',16:'Animation',35:'Comedy',80:'Crime',99:'Documentary',18:'Drama',10751:'Family',14:'Fantasy',36:'History',27:'Horror',10402:'Music',9648:'Mystery',10749:'Romance',878:'Science Fiction',10770:'TV Movie',53:'Thriller',10752:'War',37:'Western'};
function scanOptions(body){
  const currentYear=new Date().getUTCFullYear();
  let from=Number(body.yearFrom)||currentYear-2, to=Number(body.yearTo)||currentYear;
  from=Math.max(1900,Math.min(currentYear,from));to=Math.max(1900,Math.min(currentYear,to));
  if(from>to)[from,to]=[to,from];
  const excluded=[];if(!body.includeAnimation)excluded.push(16);if(!body.includeDocumentary)excluded.push(99);
  return {from,to,excluded};
}
function allowedMovie(movie,options){
  const year=Number((movie.release_date||'').slice(0,4));
  return year>=options.from&&year<=options.to&&!(movie.genre_ids||[]).some(id=>options.excluded.includes(id));
}
async function ukProviders(id,env){
  const watch=await tmdb(`/movie/${id}/watch/providers`,env),gb=watch.results?.GB||{};
  return [...(gb.flatrate||[]),...(gb.free||[]),...(gb.ads||[])].map(p=>p.provider_name).filter((v,i,a)=>a.indexOf(v)===i);
}
async function recentRtMovies(){
  const response=await fetch('https://www.rottentomatoes.com/browse/movies_at_home/streaming_new_releases',{headers:{'user-agent':'Mozilla/5.0 (compatible; FilmPicker/1.0; personal watchlist)','accept':'text/html'}});
  if(!response.ok)throw new Error(`RT new releases returned ${response.status}`);
  const html=await response.text(),seen=new Set(),items=[];
  const matches=html.matchAll(/href=["'](?:https?:\/\/www\.rottentomatoes\.com)?(\/m\/[a-z0-9_-]+)(?:[^"']*)["'][^>]*>([\s\S]{0,900}?)<\/a>/gi);
  for(const match of matches){
    const path=match[1];if(seen.has(path))continue;seen.add(path);
    const title=path.split('/').pop().replace(/[_-]+/g,' ').replace(/\s+/g,' ').trim();
    if(title)items.push({path,title});
  }
  return items;
}
async function rtPage(path){
  const url=`https://www.rottentomatoes.com${path}`;
  const response=await fetch(url,{headers:{'user-agent':'Mozilla/5.0 (compatible; FilmPicker/1.0; personal watchlist)','accept':'text/html'}});
  if(!response.ok)throw new Error(`RT title page returned ${response.status}`);
  return {url,...rtData(await response.text())};
}
async function rottenTomatoes(title,year){
  const searchUrl=`https://www.rottentomatoes.com/search?search=${encodeURIComponent(`${title} ${year||''}`.trim())}`;
  const search=await fetch(searchUrl,{headers:{'user-agent':'Mozilla/5.0 (compatible; FilmPicker/1.0; personal watchlist)','accept':'text/html'}});
  if(!search.ok)throw new Error(`RT search returned ${search.status}`);
  const html=await search.text();
  const matches=[...html.matchAll(/href=["'](?:https?:\/\/www\.rottentomatoes\.com)?(\/m\/[a-z0-9_-]+)["'][^>]*>([\s\S]{0,400}?)<\/a>/gi)];
  const target=titleSlug(title,year);
  let chosen=matches.map(m=>({path:m[1],text:titleSlug(cleanText(m[2]))})).find(m=>m.text.includes(target)||target.includes(m.text));
  if(!chosen){
    const paths=[...html.matchAll(/(?:https?:\/\/www\.rottentomatoes\.com)?(\/m\/[a-z0-9_-]+)/gi)].map(m=>m[1]);
    const slug=target.replace(/ /g,'_');const path=paths.find(p=>p.toLowerCase().includes(slug.slice(0,Math.min(18,slug.length))));
    if(path)chosen={path};
  }
  if(!chosen)return {url:null,audience:null,critic:null,count:null,countEstimated:false};
  const url=`https://www.rottentomatoes.com${chosen.path}`;
  const page=await fetch(url,{headers:{'user-agent':'Mozilla/5.0 (compatible; FilmPicker/1.0; personal watchlist)','accept':'text/html'}});
  if(!page.ok)throw new Error(`RT title page returned ${page.status}`);
  return {url,...rtData(await page.text())};
}
async function tmdb(path,env){
  if(!env.TMDB_TOKEN)throw new Error('TMDB_TOKEN is not configured.');
  const response=await fetch(`https://api.themoviedb.org/3${path}`,{headers:{authorization:`Bearer ${env.TMDB_TOKEN}`,accept:'application/json'}});
  if(!response.ok)throw new Error(`TMDB returned ${response.status}`);
  return response.json();
}
function auth(request,env){return Boolean(env.FILM_APP_KEY)&&request.headers.get('x-film-key')===env.FILM_APP_KEY;}
function rank(row){
  if(row.rt_audience_score==null||row.rt_audience_score==='')return null;
  const audience=Number(row.rt_audience_score);if(!Number.isFinite(audience))return null;
  const count=Math.max(0,Number(row.rt_audience_count)||0), baseline=65, adjusted=(audience*count+baseline*500)/(count+500);
  const critic=row.rt_critic_score==null?null:Number(row.rt_critic_score), tmdb=Number(row.tmdb_score)||0;
  return Math.round(adjusted*.85+(critic==null?adjusted:critic)*.1+tmdb*.5);
}
async function list(db){
  await db.prepare("UPDATE films SET status='dismissed' WHERE status IN ('candidate','shortlist') AND tmdb_id IN (SELECT tmdb_id FROM film_votes WHERE vote='pass')").run();
  const [films,votes]=await Promise.all([db.prepare('SELECT * FROM films ORDER BY CASE status WHEN \'shortlist\' THEN 0 WHEN \'candidate\' THEN 1 WHEN \'watched\' THEN 2 ELSE 3 END, refreshed_at DESC').all(),db.prepare('SELECT tmdb_id,person,vote FROM film_votes').all()]);
  const votesByFilm={};for(const vote of votes.results){(votesByFilm[vote.tmdb_id]??={})[vote.person]=vote.vote;}
  return films.results.map(f=>({...f,genres:JSON.parse(f.genres||'[]'),providers:JSON.parse(f.providers||'[]'),votes:votesByFilm[f.tmdb_id]||{},rank:rank(f)}));
}
async function scan(env,body={}){
  const options=scanOptions(body),knownRows=await env.FILM_DB.prepare('SELECT tmdb_id FROM films').all();
  const missingRuntime=await env.FILM_DB.prepare('SELECT tmdb_id,rt_url FROM films WHERE runtime IS NULL AND rt_url IS NOT NULL LIMIT 2').all();
  for(const film of missingRuntime.results){
    try{const runtimeData=await rtPage(new URL(film.rt_url).pathname);if(runtimeData.runtime)await env.FILM_DB.prepare('UPDATE films SET runtime=? WHERE tmdb_id=?').bind(runtimeData.runtime,film.tmdb_id).run();}catch{}
  }
  const known=new Set(knownRows.results.map(row=>Number(row.tmdb_id))),selected=[],selectedIds=new Set();let rtUnavailable=0,rtPriority=0;
  const push=async(movie,providers,rt,priority=false)=>{
    if(!movie||known.has(Number(movie.id))||selectedIds.has(Number(movie.id)))return false;
    selectedIds.add(Number(movie.id));selected.push({movie,providers,rt});if(priority)rtPriority++;return true;
  };
  try{
    const recent=(await recentRtMovies()).slice(0,3);
    for(const entry of recent){
      if(rtPriority>=4||selected.length>=10)break;
      try{
        const rt=await rtPage(entry.path);
        const search=await tmdb(`/search/movie?language=en-GB&include_adult=false&query=${encodeURIComponent(entry.title)}`,env);
        const normalized=titleSlug(entry.title);
        const movie=(search.results||[]).find(item=>titleSlug(item.title||item.original_title)===normalized&&allowedMovie(item,options)&&!known.has(Number(item.id)));
        if(!movie)continue;
        const providers=await ukProviders(movie.id,env);if(!providers.length)continue;
        await push(movie,providers,rt,true);
      }catch{rtUnavailable++;}
    }
  }catch{rtUnavailable++;}
  const base='/discover/movie?language=en-GB&region=GB&watch_region=GB&with_watch_monetization_types=flatrate&sort_by=primary_release_date.desc&vote_count.gte=100';
  const today=new Date().toISOString().slice(0,10),endDate=options.to===new Date().getUTCFullYear()?today:`${options.to}-12-31`;
  const query=`&primary_release_date.gte=${options.from}-01-01&primary_release_date.lte=${endDate}${options.excluded.length?`&without_genres=${options.excluded.join(',')}`:''}`;
  for(let page=1;selected.length<10&&page<=6;page++){
    const data=await tmdb(`${base}${query}&page=${page}`,env);
    for(const movie of data.results||[]){
      if(selected.length>=10)break;
      if(known.has(Number(movie.id))||selectedIds.has(Number(movie.id))||!allowedMovie(movie,options))continue;
      try{
        const providers=await ukProviders(movie.id,env);if(!providers.length)continue;
        await push(movie,providers,null,false);
      }catch{}
    }
    if(page>=Number(data.total_pages||page))break;
  }
  let updated=0;
  for(const {movie,providers,rt:priorityRt} of selected){
    let rt=priorityRt||{url:null,audience:null,critic:null,count:null,countEstimated:false};
    if(!priorityRt){try{rt=await rottenTomatoes(movie.title,(movie.release_date||'').slice(0,4));}catch{rtUnavailable++;}}
    const genres=(movie.genre_ids||[]).map(id=>genreNames[id]).filter(Boolean);
    await env.FILM_DB.prepare(`INSERT INTO films (tmdb_id,title,release_year,overview,poster_path,runtime,genres,providers,tmdb_score,tmdb_votes,rt_url,rt_audience_score,rt_audience_count,rt_count_estimated,rt_critic_score,refreshed_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP)
      ON CONFLICT(tmdb_id) DO UPDATE SET title=excluded.title,release_year=excluded.release_year,overview=excluded.overview,poster_path=excluded.poster_path,runtime=excluded.runtime,genres=excluded.genres,providers=excluded.providers,tmdb_score=excluded.tmdb_score,tmdb_votes=excluded.tmdb_votes,rt_url=COALESCE(excluded.rt_url,films.rt_url),rt_audience_score=COALESCE(excluded.rt_audience_score,films.rt_audience_score),rt_audience_count=COALESCE(excluded.rt_audience_count,films.rt_audience_count),rt_count_estimated=CASE WHEN excluded.rt_audience_count IS NULL THEN films.rt_count_estimated ELSE excluded.rt_count_estimated END,rt_critic_score=COALESCE(excluded.rt_critic_score,films.rt_critic_score),refreshed_at=CURRENT_TIMESTAMP`)
      .bind(movie.id,movie.title,Number((movie.release_date||'').slice(0,4))||null,movie.overview||'',movie.poster_path,rt.runtime||null,JSON.stringify(genres),JSON.stringify(providers),movie.vote_average,movie.vote_count,rt.url,rt.audience,rt.count,rt.countEstimated?1:0,rt.critic).run();updated++;
  }
  return {updated,rtUnavailable,rtPriority};
}
export async function onRequestGet({request,env}){
  if(!auth(request,env))return json({error:'Access denied.'},401);
  try{return json({films:await list(env.FILM_DB)});}catch{return json({error:'Film list is unavailable.'},503);}
}
export async function onRequestPost({request,env}){
  if(!auth(request,env))return json({error:'Access denied.'},401);
  try{
    const body=await request.json();
    if(body.action==='scan')return json(await scan(env,body));
    const id=Number(body.tmdbId);if(!Number.isInteger(id)||id<=0)return json({error:'Invalid film.'},400);
    if(body.action==='vote'){
      if(!['dan','wife'].includes(body.person)||!['interested','pass'].includes(body.vote))return json({error:'Invalid vote.'},400);
      await env.FILM_DB.prepare('INSERT INTO film_votes(tmdb_id,person,vote) VALUES (?,?,?) ON CONFLICT(tmdb_id,person) DO UPDATE SET vote=excluded.vote,updated_at=CURRENT_TIMESTAMP').bind(id,body.person,body.vote).run();
      if(body.vote==='pass')await env.FILM_DB.prepare("UPDATE films SET status='dismissed' WHERE tmdb_id=? AND status IN ('candidate','shortlist')").bind(id).run();
      else {
        const pass=await env.FILM_DB.prepare("SELECT COUNT(*) AS n FROM film_votes WHERE tmdb_id=? AND vote='pass'").bind(id).first();
        if(!pass?.n)await env.FILM_DB.prepare("UPDATE films SET status='candidate' WHERE tmdb_id=? AND status='dismissed'").bind(id).run();
      }
    }else if(body.action==='status'){
      if(!['candidate','shortlist','watched','dismissed'].includes(body.status))return json({error:'Invalid status.'},400);
      await env.FILM_DB.prepare('UPDATE films SET status=? WHERE tmdb_id=?').bind(body.status,id).run();
    }else if(body.action==='rt-edit'){
      const score=body.score===''?null:Number(body.score),count=body.count===''?null:Number(body.count);
      if((score!==null&&(!Number.isInteger(score)||score<0||score>100))||(count!==null&&(!Number.isInteger(count)||count<0)))return json({error:'Enter a score from 0 to 100 and a non-negative audience count.'},400);
      await env.FILM_DB.prepare('UPDATE films SET rt_audience_score=?,rt_audience_count=?,rt_count_estimated=0,refreshed_at=CURRENT_TIMESTAMP WHERE tmdb_id=?').bind(score,count,id).run();
    }else return json({error:'Unknown action.'},400);
    return json({films:await list(env.FILM_DB)});
  }catch(error){return json({error:error.message||'Film service unavailable.'},503);}
}
