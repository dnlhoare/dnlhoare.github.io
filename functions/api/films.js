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
  return {audience:audience?Number(audience[1]):null,critic:critic?Number(critic[1]):null,count:parsed.count,countEstimated:parsed.estimated};
}
function titleSlug(title,year){return `${title} ${year||''}`.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();}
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
  const audience=Number(row.rt_audience_score);if(!Number.isFinite(audience))return null;
  const count=Math.max(0,Number(row.rt_audience_count)||0), baseline=65, adjusted=(audience*count+baseline*500)/(count+500);
  const critic=row.rt_critic_score==null?null:Number(row.rt_critic_score), tmdb=Number(row.tmdb_score)||0;
  return Math.round(adjusted*.85+(critic==null?adjusted:critic)*.1+tmdb*.5);
}
async function list(db){
  const [films,votes]=await Promise.all([db.prepare('SELECT * FROM films ORDER BY CASE status WHEN \'shortlist\' THEN 0 WHEN \'candidate\' THEN 1 WHEN \'watched\' THEN 2 ELSE 3 END, refreshed_at DESC').all(),db.prepare('SELECT tmdb_id,person,vote FROM film_votes').all()]);
  const votesByFilm={};for(const vote of votes.results){(votesByFilm[vote.tmdb_id]??={})[vote.person]=vote.vote;}
  return films.results.map(f=>({...f,genres:JSON.parse(f.genres||'[]'),providers:JSON.parse(f.providers||'[]'),votes:votesByFilm[f.tmdb_id]||{},rank:rank(f)}));
}
async function scan(env){
  const data=await tmdb('/discover/movie?language=en-GB&region=GB&watch_region=GB&with_watch_monetization_types=flatrate&sort_by=vote_average.desc&vote_count.gte=100&page=1',env);
  const selected=(data.results||[]).slice(0,10);let updated=0,rtUnavailable=0;
  const enriched=await Promise.all(selected.map(async movie=>{
    const [details,watch]=await Promise.all([tmdb(`/movie/${movie.id}?language=en-GB`,env),tmdb(`/movie/${movie.id}/watch/providers`,env)]);
    const gb=watch.results?.GB||{}, providers=[...(gb.flatrate||[]),...(gb.free||[]),...(gb.ads||[])].map(p=>p.provider_name).filter((v,i,a)=>a.indexOf(v)===i);
    return {movie,details,providers};
  }));
  for(const {movie,details,providers} of enriched){
    let rt={url:null,audience:null,critic:null,count:null,countEstimated:false};
    try{rt=await rottenTomatoes(movie.title,(movie.release_date||'').slice(0,4));}catch{rtUnavailable++;}
    await env.FILM_DB.prepare(`INSERT INTO films (tmdb_id,title,release_year,overview,poster_path,runtime,genres,providers,tmdb_score,tmdb_votes,rt_url,rt_audience_score,rt_audience_count,rt_count_estimated,rt_critic_score,refreshed_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP)
      ON CONFLICT(tmdb_id) DO UPDATE SET title=excluded.title,release_year=excluded.release_year,overview=excluded.overview,poster_path=excluded.poster_path,runtime=excluded.runtime,genres=excluded.genres,providers=excluded.providers,tmdb_score=excluded.tmdb_score,tmdb_votes=excluded.tmdb_votes,rt_url=COALESCE(excluded.rt_url,films.rt_url),rt_audience_score=COALESCE(excluded.rt_audience_score,films.rt_audience_score),rt_audience_count=COALESCE(excluded.rt_audience_count,films.rt_audience_count),rt_count_estimated=CASE WHEN excluded.rt_audience_count IS NULL THEN films.rt_count_estimated ELSE excluded.rt_count_estimated END,rt_critic_score=COALESCE(excluded.rt_critic_score,films.rt_critic_score),refreshed_at=CURRENT_TIMESTAMP`)
      .bind(movie.id,movie.title,Number((movie.release_date||'').slice(0,4))||null,details.overview||'',details.poster_path,details.runtime,JSON.stringify((details.genres||[]).map(g=>g.name)),JSON.stringify(providers),movie.vote_average,movie.vote_count,rt.url,rt.audience,rt.count,rt.countEstimated?1:0,rt.critic).run();updated++;
  }
  return {updated,rtUnavailable};
}
export async function onRequestGet({request,env}){
  if(!auth(request,env))return json({error:'Access denied.'},401);
  try{return json({films:await list(env.FILM_DB)});}catch{return json({error:'Film list is unavailable.'},503);}
}
export async function onRequestPost({request,env}){
  if(!auth(request,env))return json({error:'Access denied.'},401);
  try{
    const body=await request.json();
    if(body.action==='scan')return json(await scan(env));
    const id=Number(body.tmdbId);if(!Number.isInteger(id)||id<=0)return json({error:'Invalid film.'},400);
    if(body.action==='vote'){
      if(!['dan','wife'].includes(body.person)||!['interested','pass'].includes(body.vote))return json({error:'Invalid vote.'},400);
      await env.FILM_DB.prepare('INSERT INTO film_votes(tmdb_id,person,vote) VALUES (?,?,?) ON CONFLICT(tmdb_id,person) DO UPDATE SET vote=excluded.vote,updated_at=CURRENT_TIMESTAMP').bind(id,body.person,body.vote).run();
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
