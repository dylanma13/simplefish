import { mateNet } from '../src/mateNet'
import { finish } from '../src/sacrifice'
// An offline reader for the audit. No network calls or user data.
import { readFileSync, writeFileSync } from 'node:fs'
import { Chess } from 'chess.js'
import { describeMove } from '../src/describeMove'
import { shieldOffer } from '../src/kingAttack'
import { notation, pawnScore } from '../src/game'

const [file, output, scoreFile] = process.argv.slice(2)
const games = JSON.parse(readFileSync(file, 'utf8'))
if (scoreFile) {
  const scores = new Map(JSON.parse(readFileSync(scoreFile, 'utf8')).map((r) => [r.id, r] as const))
  for (const g of games)
    for (const row of g.rows) {
      const data = scores.get(row.id)
      if (!data) continue
      if (row.fen !== data.fen || (row.next && row.next !== data.score))
        throw Error('Stale analysis at ' + row.id)
      row.evaluation = {
        overall: data.score,
        static: pawnScore(data.snapshot),
        adjustment: data.adjustment === undefined ? '—' : pawnScore(data.adjustment),
        large: Math.abs(data.adjustment) >= 100,
      }
    }
}
const count = games.reduce((n, g) => n + g.rows.length, 0)
const masterMoves = games
  .filter((g) => g.group === 'GM' || g.group === 'Master')
  .flatMap((g) => g.rows)
  .filter((r) => !r.book)
const first = masterMoves.filter((r) => r.rank === 1).length
const topThree = masterMoves.filter((r) => r.rank >= 1 && r.rank <= 3).length
const pct = (n: number) => ((100 * n) / masterMoves.length).toFixed(1) + '%'
console.log({
  first,
  topThree,
  eligible: masterMoves.length,
  firstRate: pct(first),
  topThreeRate: pct(topThree),
})
const fen = 'r3r1k1/pp1q1pp1/2pbb1n1/3p3p/3P4/2N1BP1P/PPP3PN/R2QR1K1 b - - 0 16'
const cases = [
  'Bxh3 gxh3 Nh4 Ng4 hxg4 fxg4 Re6 Bf2 Rh6',
  'Bxh3 gxh3 Qxh3 Qd2 Nh4',
  'Bxh3 gxh3 Nh4 f4 Qxh3 Qd2',
]
const rows = cases.map((line, i) => {
  const b = new Chess(fen)
  const moves = line.split(' ').map((s) => b.move(s))
  const [root, ...pv] = moves
  const offer = shieldOffer(root)
  return {
    ...describeMove({ root, pv, offer }),
    grade: ['Block the diagonal', 'Defend g2', 'Delay the defense'][i],
    fen: root.after,
    move: notation([root]),
    variation: notation(pv, 12),
    frames: [fen, ...moves.map((m) => m.after)],
    marks: [[], ...moves.map((m) => [m.from, m.to])],
    steps: ['Before', ...moves.map((m) => m.san)],
  }
})
games.unshift({ title: 'Bishop sacrifice on h3', rows })
for (const game of games.slice(1)) {
  const board = new Chess()
  for (const row of game.rows) {
    const last = board.move(row.move.split(' ').at(-1))
    if (last.after !== row.fen) throw Error('Mismatched game record at ' + row.id)
    row.highlights = [last.from, last.to]
    if (board.isCheckmate()) {
      row.title = mateNet(last)?.title ?? 'Checkmate'
      row.why = mateNet(last)?.why ?? finish(last)
      row.terminal = 'Checkmate'
    }
  }
}
for (const game of games)
  for (const r of game.rows) {
    delete r.comparison
    delete r.check
  }
const pieces = readFileSync(
  'node_modules/@lichess-org/chessground/assets/chessground.cburnett.css',
  'utf8',
)
const page = `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>SimpleFish · Move explanations</title>
<style>
${pieces}
*{box-sizing:border-box}body{background:#161918;color:#f2f4ed;margin:0;font:16px/1.56 system-ui,sans-serif}main{max-width:1180px;margin:auto;padding:28px 4vw}
header{display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid #39423b;padding-bottom:12px}header strong{font-size:1.3rem;letter-spacing:-.04em}
small,footer{color:#adb5b1}footer{font-size:.85rem;border-top:1px solid #39423b;padding-top:17px;margin-top:25px}
h1{font-size:clamp(25px,3vw,39px);letter-spacing:-.04em;line-height:1.1;margin:25px 0 13px}
h2{line-height:1.22;letter-spacing:-.025em;margin:15px 0 12px;font-size:1.55rem}
a{color:#c6e7a5}section{display:grid;grid-template-columns:1fr 1fr;gap:34px;margin-top:18px}
section>*{min-width:0}#board{display:grid;grid-template-columns:repeat(8,1fr);aspect-ratio:1;overflow:hidden;border-radius:5px}
piece{position:relative;background:#ecefd6 center/94% no-repeat}piece.dark{background-color:#759552}piece em{font-size:11px;line-height:1;font-style:normal;position:absolute;bottom:1px;right:2px;color:#324329}
piece.recent{box-shadow:inset 0 0 0 100px #ffd14054}piece.dark em{color:#fff}button,select{font:inherit;background:#272e2a;color:#f1f4ed;border:1px solid #414a44;cursor:pointer;border-radius:6px;padding:8px 12px;max-width:100%}
button:hover,select:hover{background:#343d36}button:disabled{opacity:.38}select{width:100%}#moves{display:flex;gap:7px;margin-top:12px}
#moves select{flex:1}#tag{color:#b7df93;font-size:.94rem;font-weight:650}
#scores{margin-top:18px;padding:15px 0;border-top:1px solid #414a44}
#scores dl{display:flex;flex-wrap:wrap;gap:5px 24px;font-variant-numeric:tabular-nums}
#scores dd{margin:0;font-weight:620;font-size:1.2rem}#scores dt{color:#adb5b1;font-size:.86rem}
#scores dl div:first-child dd{color:#b7df93}
#samples{display:flex;flex-wrap:wrap;gap:6px;margin:15px 0}
#samples button{font-size:.86rem;padding:5px 9px}
#match{display:block;margin:10px 0;line-height:1.4}
#why,#follow{color:#d6dcd6}
#line{background:#1e2421;padding:13px 15px;border-left:3px solid #96b174;border-radius:0 5px 5px 0;font-weight:560}
#steps{display:flex;gap:6px;flex-wrap:wrap}#steps button{font-size:.92rem;padding:4px 9px}button[aria-pressed=true]{background:#b4d893;color:#192012}
#score{display:block;margin:12px 0}#caption{display:flex;justify-content:space-between;align-items:center;margin-top:10px}#caption button{font-size:.85rem;padding:5px 10px}
@media(max-width:730px){section{grid-template-columns:1fr;gap:16px}main{padding:16px}header small{font-size:.75rem}#board{max-width:450px;margin:auto}}
</style>
<main>
<header><strong>♞ SimpleFish</strong><small>1.7 · Offline review</small></header>
<h1>Game review</h1>
<p>Compare SimpleFish with the moves played. Step through ${count.toLocaleString('en-US')} moves from 17 grandmaster games, two historical master games and 12 club games.</p>
<p>In the 19 grandmaster and master games, SimpleFish ranked the played move first on <strong>${first} of ${masterMoves.length}</strong> turns outside its opening book (${pct(first)}). The move appeared among its first three choices ${pct(topThree)} of the time. This measures move agreement. The explanations need a separate chess judgment.</p>
<div id="samples"></div>
<select aria-label="Game" id="game"></select>
<button id="gap" style="margin-top:10px" hidden>Next score gap of 1.00 or more →</button>
<section><div><div id="board" class="cg-wrap"></div><div id="caption"><small id="state"></small><button id="flip">Flip board</button></div></div>
<article>
<div id="moves"><button id="prev" aria-label="Previous move">←</button><select id="ply" aria-label="Move or branch"></select><button id="next" aria-label="Next move">→</button></div>
<small id="score"></small><div id="tag"></div><small id="match"></small><h2 id="title"></h2>
<p id="why"></p><p id="follow"></p><div id="steps"></div><p id="line"></p>
<div id="scores" hidden>
<strong>Inside SimpleFish</strong>
<dl><div><dt>Overall evaluation</dt><dd id="overall"></dd></div><div><dt>Static evaluation</dt><dd id="static"></dd></div><div><dt>Search adjustment</dt><dd id="adjustment"></dd></div></dl>
</div>
</article></section>
<footer>These explanations come from board rules and engine variations. A suggested continuation shows one possible defense. It does not prove every other defense loses. Game snapshots use a fixed 40,000-node SimpleFish search with archived verification data, so live evaluations can differ. The three demonstration lines are selected examples from the same position. Use ← and → to navigate outside the menus. Piece artwork by Colin M. L. Burnett, via <a href="https://github.com/lichess-org/chessground">Chessground</a>.</footer>
</main>
<script>
const data=${JSON.stringify(games).replaceAll('<', '\\u003c')};
const $=id=>document.getElementById(id);
let g=0,m=0,f=1,flip=true;
const add=(id,txt,i)=>$(id).add(new Option(txt,i));
data.forEach((entry,i)=>add('game',(i?i+' · ':'Example · ')+entry.title,i));
function draw(){
 const rows=data[g].rows,r=rows[m],fen=r.frames?r.frames[f]:r.fen
 const cells=fen.split(' ')[0].replaceAll('/','').replace(/[1-8]/g,n=>'.'.repeat(+n))
 const names={k:'king',q:'queen',r:'rook',p:'pawn',b:'bishop',n:'knight'}
 $('board').replaceChildren()
 for(let j=0;j<64;j++){
   const i=flip?63-j:j,x=i%8,y=Math.floor(i/8),c=cells[i],p=document.createElement('piece')
   p.className=((x+y)%2?'dark ':'')+(c==='.'?'':names[c.toLowerCase()]+' '+(c.toLowerCase()===c?'black':'white'))
   const marks = r.frames ? r.marks[f] : r.highlights
   if(marks.includes('abcdefgh'[x]+(8-y)))p.classList.add('recent')
   if(j%8===0||j>=56){const em=document.createElement('em');em.textContent=(j%8?'':8-y)+(j>=56?'abcdefgh'[x]:'');p.append(em)}
   $('board').append(p)
 }
 $('state').textContent=(r.steps?(f?'After '+r.steps[f]:'Before the sacrifice'):'After '+r.move)+' · '+(r.terminal||((fen.split(' ')[1]==='b'?'Black':'White')+' to move'))
 $('ply').value=m;$('prev').disabled=m===0;$('next').disabled=m===rows.length-1
 $('score').textContent=r.frames?'Click a move below to replay the attack.':r.move+' · '+(m+1)+' of '+rows.length+' · '+(r.next?'White '+r.next:r.grade)
 for(const key of ['title','why','follow'])$(key).textContent=r[key]||''
 $('tag').textContent=r.grade
 $('match').textContent=r.frames?'':('Played '+r.move+' · SimpleFish preferred '+r.best+' · '+(r.book?'Book move':r.rank?'Rank '+r.rank:'Outside top three'))
 for(const button of $('samples').children)button.setAttribute('aria-pressed',String(button.dataset.key===r.id))
 const ev=r.evaluation
 $('scores').hidden=!ev
 if(ev){
   for(const key of ['overall','static','adjustment'])$(key).textContent=ev[key]
 }
 $('steps').replaceChildren()
 if(r.steps)r.steps.forEach((name,i)=>{const b=document.createElement('button');b.textContent=name;b.setAttribute('aria-pressed',String(i===f));b.onclick=()=>{f=i;draw()};$('steps').append(b)})
 $('line').hidden=!!r.frames||!r.variation;$('line').textContent=r.variation?'One engine line · '+r.variation:''
}
function select(){m=0;f=1;flip=!g;$('ply').replaceChildren();data[g].rows.forEach((r,i)=>add('ply',g?r.move:r.grade,i));draw()}
$('game').onchange=e=>{g=+e.target.value;select()}
$('ply').onchange=e=>{m=+e.target.value;f=1;draw()}
$('prev').onclick=()=>{if(m>0){m--;f=1;draw()}}
$('next').onclick=()=>{if(m<data[g].rows.length-1){m++;f=1;draw()}}
$('flip').onclick=()=>{flip=!flip;draw()}
for(const [key,label] of [['26.53','A trapped bishop'],['25.58','A risky pawn grab'],['27.51','An in-between check'],['28.81','Ding’s pawn push'],['28.87','The promotion defense'],['29.41','Double check'],['30.43','Queen sacrifice']]){
 const index=data.findIndex(game=>game.rows.some(r=>r.id===key))
 if(index<0)continue
 const b=document.createElement('button')
 b.dataset.key=key;b.textContent=label
 b.onclick=()=>{g=index;$('game').value=g;select();m=data[g].rows.findIndex(r=>r.id===key);draw()}
 $('samples').append(b)
}
const gaps=data.flatMap((game,i)=>game.rows.flatMap((row,j)=>row.evaluation?.large?[[i,j]]:[]))
$('gap').hidden=!gaps.length
$('gap').onclick=()=>{
 const [game,index]=gaps.find(([a,b])=>a>g||(a===g&&b>m))||gaps[0]
 if(g!==game){g=game;$('game').value=g;select()}
 m=index;draw()
}
document.onkeydown=e=>{if(e.target.tagName==='SELECT')return;if(e.key==='ArrowLeft')$('prev').click();if(e.key==='ArrowRight')$('next').click()}
if($('samples').firstChild)$('samples').firstChild.click()
else select()
</script></html>`
writeFileSync(output, page)
