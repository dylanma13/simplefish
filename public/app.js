import { evaluate } from './engine.js'
import { motifs, plan, opponentPosition } from './ideas.js'
import { fetchGames } from './imports.js'
let view = 'analysis',
  strategy = false,
  threatMove = null
let summary = [],
  running = false,
  generation = 0,
  positionId = 0
let originalPgn = '',
  gameName = '',
  chat = []
import { Chess, SQUARES } from '/rules.js'
const $ = (id) => document.getElementById(id)
const icon = (name) => '<i data-lucide="' + name + '"></i>'
const names = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' }
const color = (c) => (c === 'w' ? 'White' : 'Black')
const sample = '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5'
let game,
  moves,
  index,
  selected,
  flipped = false,
  lines = [],
  active = 0,
  revision = 0
let reviewing = false
let originalLine = null
const cache = new Map()
function load(source) {
  const g = new Chess()
  if (source) {
    if ((source.match(/^\[Event /gm) || []).length > 1)
      throw Error('Choose a single game at a time.')
    if (source.length > 500000) throw Error('Choose a single game under 500 KB.')
    g.loadPgn(source)
  }
  if (g.getHeaders().FEN && g.getHeaders().FEN !== new Chess().fen())
    throw Error('Use a game from the standard starting position.')
  if (g.history().length > 600) throw Error('Please use a game under 300 full moves.')
  if (source && !g.history().length) throw Error('No moves found. Paste a PGN with moves.')
  resetReport()
  originalLine = null
  const headers = g.getHeaders()
  gameName = headers.White && headers.White !== '?' ? headers.White + ' vs ' + headers.Black : ''
  originalPgn = source
  moves = g.history({ verbose: true })
  selectTool('analysis')
  strategy = false
  go(moves.length, Boolean(source && source !== sample))
}
function go(n, review = reviewing) {
  if (n < 0 || n > moves.length) return
  positionId++
  chat = []
  threatMove = null
  index = n
  $('restore').hidden = !originalLine
  reviewing = n > 0 && review
  game = new Chess()
  for (const m of moves.slice(0, n)) game.move(m)
  selected = null
  lines = []
  active = 0
  const history = game.history().join(' ')
  $('title').textContent = history.startsWith('e4 e5 Nf3 Nc6 Bc4')
    ? 'Italian Game'
    : n
      ? 'Position analysis'
      : 'Starting position'
  $('turn').textContent = game.isCheckmate()
    ? color(game.turn() === 'w' ? 'b' : 'w') + ' wins'
    : game.isDraw()
      ? 'Draw'
      : color(game.turn()) + (game.inCheck() ? ' in check' : ' to move')
  $('turn').className = color(game.turn()).toLowerCase()
  $('count').textContent = 'Move ' + Math.ceil(n / 2) + ' of ' + Math.ceil(moves.length / 2)
  $('prev').disabled = $('start').disabled = !n
  $('next').disabled = $('end').disabled = n === moves.length
  $('history').innerHTML =
    moves
      .map(
        (m, i) =>
          (i % 2 ? '' : '<span>' + (i / 2 + 1) + '.</span>') +
          '<button class="' +
          (i === n - 1 ? 'now' : '') +
          '" data-index="' +
          (i + 1) +
          '">' +
          m.san +
          '</button>',
      )
      .join('') || 'No moves'
  const current = $('history').querySelector('.now')
  $('history').scrollTop = current ? current.offsetTop - $('history').offsetTop - 55 : 0
  paintReport()
  draw()
  refreshChat()
  analyze()
}
function play(m) {
  const played = game.move(m)
  if (moves[index]?.lan !== played.lan) {
    if (!originalLine && (index < moves.length || summary.length || gameName)) {
      originalLine = {moves, index, summary, originalPgn, gameName}
    }
    resetReport()
    originalPgn = ''
    gameName = ''
    moves = [...moves.slice(0, index), played]
  }
  strategy = false
  selectTool('analysis')
  go(index + 1, true)
}
$('restore').onclick = () => {
  if (!originalLine) return
  resetReport()
  const saved = originalLine
  originalLine = null
  moves = saved.moves
  summary = saved.summary
  gameName = saved.gameName
  originalPgn = saved.originalPgn
  selectTool('analysis')
  strategy = false
  go(saved.index, false)
}
function draw() {
  const squares = flipped ? [...SQUARES].reverse() : SQUARES
  const legal = selected ? game.moves({ square: selected, verbose: true }) : []
  const last = moves[index - 1]
  $('board').innerHTML = squares
    .map((s, i) => {
      const piece = game.get(s)
      const classes = [
        (i + Math.floor(i / 8)) % 2 ? 'dark' : '',
        [last?.from, last?.to].includes(s) ? 'last' : '',
        s === selected ? 'selected' : '',
        legal.some((m) => m.to === s) ? 'target' : '',
      ]
      return (
        '<button data-square="' +
        s +
        '" aria-label="' +
        s +
        (piece ? ' ' + color(piece.color) + ' ' + names[piece.type] : '') +
        '" class="' +
        classes.join(' ') +
        '">' +
        (i % 8 ? '' : '<em>' + s[1] + '</em>') +
        (i < 56 ? '' : '<em class="file">' + s[0] + '</em>') +
        (piece
          ? '<piece class="' +
            names[piece.type] +
            ' ' +
            color(piece.color).toLowerCase() +
            '"></piece>'
          : '') +
        '</button>'
      )
    })
    .join('')
  const m =
    view === 'report' ? null : strategy && view === 'analysis' ? threatMove : lines[active]?.pv[0]
  if (!selected && m) {
    const xy = (s) => [
      (squares.indexOf(s) % 8) * 100 + 50,
      Math.floor(squares.indexOf(s) / 8) * 100 + 50,
    ]
    const [x, y] = xy(m.from),
      [u, v] = xy(m.to)
    const angle = (Math.atan2(v - y, u - x) * 180) / Math.PI,
      length = Math.hypot(u - x, v - y) - 10
    $('board').insertAdjacentHTML(
      'beforeend',
      '<svg viewBox="0 0 800 800"><path transform="translate(' +
        x +
        ' ' +
        y +
        ') rotate(' +
        angle +
        ')" fill="' +
        (m === threatMove ? '#d84f38' : '#f2ad21') +
        '" opacity=".91" d="M0 -9 H' +
        (length - 34) +
        ' v-14 l34 23 -34 23 v-14 H0 Z"/></svg>',
    )
  }
}
$('board').onclick = (e) => {
  if (game.isGameOver()) return
  const to = e.target.closest('button')?.dataset.square
  if (!to) return
  const from = selected
  const m = from && game.moves({ square: from, verbose: true }).find((m) => m.to === to)
  if (m?.promotion)
    return ask(
      'Promote pawn',
      '<select id="promotion"><option value="q">Queen</option><option value="r">Rook</option><option value="b">Bishop</option><option value="n">Knight</option></select>',
      () => play({ from, to, promotion: $('promotion').value }),
    )
  if (m) return play(m)
  selected = from !== to && game.get(to)?.color === game.turn() ? to : null
  draw()
}
// Cache the in-flight request as well as the result. Navigating back to a
// position while it is being searched should not queue another engine job.
function search(history, fen) {
  const body = history.map((move) => move.lan).join(' ')
  if (!cache.has(body)) {
    const request = evaluate(body)
      .then((result) => {
        return result
          .trim()
          .split('\n')
          .map((line) => parseLine(line, fen))
      })
      .catch((error) => {
        cache.delete(body)
        throw error
      })
    if (cache.size >= 610) cache.delete(cache.keys().next().value)
    cache.set(body, request)
  }
  return cache.get(body)
}

function parseLine(line, fen) {
  const [, depth, type, value, variation] = line.match(
    /depth (\d+).* score (cp|mate) (-?\d+).* pv (.+)/,
  )
  const board = new Chess(fen)
  // UCI scores describe the side to move. Store all scores from White's side.
  const amount = Number(value) * (board.turn() === 'w' ? 1 : -1)
  const pv = variation
    .split(' ')
    .slice(0, 8)
    .map((move) => board.move(move))
  const score =
    type === 'mate'
      ? (amount < 0 ? '−' : '+') + 'M' + Math.abs(amount)
      : (amount > 0 ? '+' : '') + (amount / 100).toFixed(2)
  return { depth, pv, type, amount, score }
}

function gameResult() {
  if (game.isCheckmate()) return 'Checkmate'
  if (game.isStalemate()) return 'Stalemate'
  if (game.isThreefoldRepetition()) return 'Threefold repetition'
  if (game.isInsufficientMaterial()) return 'Insufficient material'
  return 'Fifty-move rule'
}

async function analyze() {
  const id = ++revision
  const finished = game.isGameOver()
  $('depth').textContent = finished ? 'Game over' : 'Analyzing…'
  $('lines').textContent = finished ? gameResult() : ''
  $('review').textContent = 'Checking the last move…'
  $('lastMove').disabled = index === 0
  $('lastMove').textContent = index ? 'Last move · ' + moves[index - 1].san : 'Last move'
  $('strategy').setAttribute('aria-pressed', strategy)
  $('ideas').hidden = !strategy
  $('ideas').textContent = finished ? gameResult() : 'Checking threats…'
  $('lastMove').setAttribute('aria-pressed', reviewing && !strategy)
  $('suggestions').setAttribute('aria-pressed', !reviewing && !strategy)
  $('review').hidden = !reviewing || strategy
  $('lines').hidden = reviewing || strategy

  try {
    const history = moves.slice(0, index)
    if (!cache.has(history.map((m) => m.lan).join(' '))) {
      await new Promise((resolve) => setTimeout(resolve, 120))
      if (id !== revision) return
    }
    if (!finished) {
      const result = await search(history, game.fen())
      if (id !== revision) return
      lines = result
      $('depth').textContent = 'Depth ' + lines[0].depth
      render()
    }
    if (strategy && !finished) {
      const result = await threats(game)
      if (id !== revision) return
      threatMove = result.move
      showIdeas(result)
      draw()
    } else if (reviewing && !strategy) {
      const previous = await search(history.slice(0, -1), history.at(-1).before)
      if (id !== revision) return
      showReview(history.at(-1), previous)
    }
  } catch (error) {
    if (id !== revision) return
    console.error(error)
    const panel = strategy ? $('ideas') : reviewing ? $('review') : $('lines')
    $('depth').textContent = 'Analysis unavailable'
    panel.innerHTML = '<button id="retry">Retry</button>'
    $('retry').onclick = analyze
  }
}

function switchView(review, ideas = false) {
  strategy = ideas
  threatMove = null
  reviewing = review
  active = 0
  selected = null
  draw()
  analyze()
}
$('suggestions').onclick = () => switchView(false)
$('lastMove').onclick = () => switchView(true)

// A move already in MultiPV can be compared at the same root and depth.
// For other moves, use the opponent's best score after the move.
function assess(move, previous, reply, position = game) {
  const best = previous[0]
  const candidate = previous.find((line) => line.pv[0].lan === move.lan)
  const side = move.color === 'w' ? 1 : -1
  const isMate = (line) => line?.type === 'mate'
  const winningMate = (line) => isMate(line) && line.amount * side > 0
  const losingMate = (line) => isMate(line) && line.amount * side < 0
  const outcome = reply ?? { type: 'cp', amount: 0, score: '0.00' }
  if (position.isCheckmate()) return { label: 'Checkmate', tone: 'good' }
  if (losingMate(outcome)) {
    return losingMate(best)
      ? { label: 'Already facing mate', tone: 'warn' }
      : { label: 'Allows mate', tone: 'bad' }
  }
  if (winningMate(outcome)) return { label: 'Forced mate', tone: 'good' }
  if (winningMate(best) && !winningMate(candidate)) return { label: 'Missed mate', tone: 'bad' }
  if (candidate === best) return { label: 'Best move', tone: 'good' }
  if (isMate(best)) return { label: 'Move review', tone: 'neutral' }
  const played =
    reply && candidate?.type === 'cp' && best.depth === candidate.depth ? candidate : outcome
  const loss = Math.max(0, side * (best.amount - played.amount))
  if (loss >= 250) return { label: 'Blunder', tone: 'bad', played }
  if (loss >= 100) return { label: 'Mistake', tone: 'bad', played }
  if (loss >= 50) return { label: 'Inaccuracy', tone: 'warn', played }
  return { label: 'Good move', tone: 'good', played }
}

function mateExplanation(move, reply, better) {
  const position = new Chess(reply.after)
  const king = SQUARES.find((square) => {
    const piece = position.get(square)
    return piece?.type === 'k' && piece.color === move.color
  })
  const attacker = position.attackers(king, reply.color)[0]
  const reason = [color(reply.color) + ' checkmates with ' + reply.san + '.']
  if (attacker) {
    const defenders = position.attackers(attacker, reply.color)
    const protector = defenders.find((square) => position.get(square).type !== 'k')
    const adjacent = position.attackers(attacker, move.color).includes(king)
    if (adjacent && protector) {
      reason.push(
        'The ' +
          names[position.get(protector).type] +
          ' on ' +
          protector +
          ' guards ' +
          attacker +
          ', so the king cannot take the checking piece.',
      )
    }
  }
  // Only suggest a defense if it is legal against the same reply in the better line.
  const alternative = new Chess(better.after)
  const check = alternative.moves({ verbose: true }).find((m) => m.lan === reply.lan)
  if (check?.san.endsWith('+')) {
    alternative.move(check)
    const defenses = alternative.moves({ verbose: true })
    const defense = defenses.find((m) => m.to === check.to && m.captured) ?? defenses[0]
    reason.push(
      'After ' +
        better.san +
        ', ' +
        color(move.color) +
        ' can answer ' +
        check.san +
        ' with ' +
        defense.san +
        '.',
    )
  }
  return reason.join(' ')
}

function describeReply(move, reply, better) {
  if (reply.san.endsWith('#')) return mateExplanation(move, reply, better)
  const opponent = color(reply.color)
  const position = new Chess(reply.after)
  const target = reply.isEnPassant() ? reply.to[0] + reply.from[1] : reply.to
  const details = []
  if (reply.captured) {
    details.push(
      'With ' +
        reply.san +
        ', ' +
        opponent +
        ' takes the ' +
        names[reply.captured] +
        ' on ' +
        target +
        '.',
    )
    if (!position.moves({ verbose: true }).some((m) => m.to === reply.to && m.captured)) {
      details.push(color(move.color) + ' cannot immediately recapture on ' + reply.to + '.')
    }
  }
  if (reply.san.includes('+')) {
    details.push(reply.san + ' forces ' + color(move.color) + ' to answer the check.')
  }
  if (reply.promotion) details.push(opponent + ' promotes to a ' + names[reply.promotion] + '.')
  if (!details.length) {
    const targets = SQUARES.filter((s) => {
      const piece = position.get(s)
      return (
        piece?.color === move.color &&
        piece.type !== 'p' &&
        position.attackers(s, reply.color).includes(reply.to)
      )
    })
    if (targets.length) {
      const pieces = targets.map((s) => names[position.get(s).type] + ' on ' + s)
      details.push(reply.san + ' attacks the ' + pieces.join(' and the ') + '.')
    } else {
      const reason = explain([reply]).replace(/your/gi, opponent + '’s')
      details.push(opponent + ' can reply with ' + reply.san + '.')
      if (!reason.startsWith('Move the ')) details.push(reason)
    }
  }
  return details.join(' ')
}

function showReview(move, previous) {
  const best = previous[0]
  const reply = lines[0]
  const verdict = assess(move, previous, reply)
  const alternative = !game.isCheckmate() && best.pv[0].lan !== move.lan
  const brief = $('detail').value === 'Brief'
  const detailed = $('detail').value === 'Detailed'
  const heading = Math.ceil(index / 2) + (move.color === 'w' ? '. ' : '... ') + move.san
  let summary = reply ? describeReply(move, reply.pv[0], best.pv[0]) : gameResult() + '.'
  if (reply?.type === 'mate' && !reply.pv[0].san.endsWith('#')) {
    const winner = reply.amount > 0 ? 'White' : 'Black'
    summary = winner + ' can force mate in ' + Math.abs(reply.amount) + '. ' + summary
  }
  if (verdict.label === 'Missed mate') {
    summary = best.pv[0].san + ' would force mate in ' + Math.abs(best.amount) + '. ' + summary
  }
  const pattern = motifs([move, ...(reply?.pv || [])])[0] || motifs(reply?.pv || [])[0]
  if (pattern && !brief) summary += ' ' + pattern.name + '. ' + pattern.text
  const after = verdict.played?.score ?? reply?.score ?? (game.isCheckmate() ? 'Mate' : '0.00')
  const evaluation = alternative ? best.score + ' → ' + after : after
  const comparison =
    alternative && !brief
      ? '<div class="instead"><b>Stockfish preferred ' +
        best.pv[0].san +
        '</b><p>' +
        explain(best.pv) +
        '</p></div>'
      : ''
  $('review').innerHTML = `
    <div class="row"><h3>${heading}</h3><span class="verdict ${verdict.tone}">${verdict.label}</span></div>
    <div class="evaluation">White’s evaluation &nbsp; ${evaluation}</div>
    <p>${summary}</p>
    ${
      reply
        ? '<div class="variation"><div>BEST REPLY · ' +
          color(game.turn()).toUpperCase() +
          '</div>' +
          notation(reply.pv, brief ? 1 : detailed ? 8 : 4) +
          '</div>'
        : ''
    }
    ${comparison}
    <div class="actions">
      ${alternative ? '<button id="compare">See ' + best.pv[0].san + '</button>' : ''}
      ${reply ? '<button class="primary" id="respond">Play ' + reply.pv[0].san + '</button>' : ''}
    </div>`
  if (alternative) $('compare').onclick = () => go(index - 1, false)
  if (reply) $('respond').onclick = () => play(reply.pv[0])
}

function notation(pv, count) {
  return pv
    .slice(0, count)
    .map((move, offset) => {
      const number = Math.floor((index + offset) / 2) + 1
      const prefix = move.color === 'w' ? number + '. ' : offset ? '' : number + '... '
      return prefix + move.san
    })
    .join(' ')
}

function explain([m, reply, follow]) {
  const tactic = motifs([m, reply, follow])[0]
  if (tactic) return tactic.name + '. ' + tactic.text
  const game = new Chess(m.before)
  const after = new Chess(m.after)
  const targets = SQUARES.filter((s) => after.attackers(s, m.color).includes(m.to))
  const attacked = targets.filter((s) => after.get(s)?.color === after.turn())
  const center = targets.filter((s) => ['d4', 'e4', 'd5', 'e5'].includes(s))
  const defended = targets.filter(
    (s) => after.get(s)?.color === m.color && after.isAttacked(s, after.turn()),
  )
  // Check that a proposed central pawn break is legal in the actual engine line.
  const breakMove = follow?.piece === 'p' && center.includes(follow.to) && !follow.captured
  const future = breakMove ? new Chess(follow.after) : null
  const threats = breakMove
    ? SQUARES.filter(
        (s) =>
          future.get(s)?.color === future.turn() &&
          future.attackers(s, follow.color).includes(follow.to),
      )
    : []
  const opened = game
    .attackers(m.from, m.color)
    .filter(
      (s) =>
        game.get(s)?.type === 'b' &&
        !after.get(m.from) &&
        after.attackers(m.from, m.color).includes(s),
    )
  const describe = (board, squares) =>
    squares.map((s) => names[board.get(s).type] + ' on ' + s).join(' and the ')
  let why
  if (m.san.endsWith('#'))
    why = 'Checkmate. The king has no escape and the check cannot be answered.'
  else if (m.isKingsideCastle() || m.isQueensideCastle())
    why =
      'Castling moves your king away from the center and brings your rook to ' +
      (m.isKingsideCastle() ? 'f' : 'd') +
      m.from[1] +
      '.'
  else if (m.promotion)
    why =
      'Your pawn becomes a ' +
      names[m.promotion] +
      (m.captured ? ' and takes the ' + names[m.captured] : '') +
      '.'
  else if (m.captured)
    why =
      'Your ' +
      names[m.piece] +
      ' captures the ' +
      names[m.captured] +
      (m.isEnPassant() ? ' en passant' : ' on ' + m.to) +
      '.'
  else if (m.san.includes('+'))
    why = 'This gives check. ' + color(after.turn()) + ' has to deal with the check immediately.'
  else if (attacked.length)
    why =
      'From ' +
      m.to +
      ', your ' +
      names[m.piece] +
      ' attacks the ' +
      attacked.map((s) => names[after.get(s).type] + ' on ' + s).join(' and the ') +
      '.'
  else if (breakMove && threats.length)
    why =
      'Your ' +
      names[m.piece] +
      ' supports a push to ' +
      follow.to +
      '. After ' +
      reply.san +
      ', ' +
      follow.san +
      ' would attack the ' +
      describe(future, threats) +
      '.'
  else if (defended.length)
    why =
      'Your ' +
      names[m.piece] +
      ' protects the ' +
      describe(after, defended) +
      '.' +
      (opened.length ? ' This also opens a diagonal for the bishop on ' + opened[0] + '.' : '')
  else if (center.length)
    why =
      'Your ' +
      names[m.piece] +
      ' on ' +
      m.to +
      ' helps control the center by covering ' +
      center.join(' and ') +
      '.'
  else if (['e4', 'd4', 'e5', 'd5'].includes(m.to))
    why =
      'Your ' +
      names[m.piece] +
      ' occupies a central square' +
      (m.piece === 'p' ? ' and gains space in the center' : '') +
      '.'
  else if (reply && follow)
    why =
      'After ' +
      m.san +
      ', Stockfish expects ' +
      reply.san +
      '. The idea in this line is to follow up with ' +
      follow.san +
      '.'
  else why = 'Move the ' + names[m.piece] + ' from ' + m.from + ' to ' + m.to + '.'
  if ($('detail').value === 'Brief') return why.split('. ')[0].replace(/\.?$/, '.')
  if ($('detail').value === 'Detailed' && reply && !why.includes(reply.san)) {
    const response = reply.captured
      ? ' captures your ' + names[reply.captured] + ' with '
      : ' replies with '
    why += ' ' + color(reply.color) + response + reply.san + '.'
    if (follow)
      why +=
        ' You can then ' +
        (follow.captured ? 'take the ' + names[follow.captured] + ' with ' : 'play ') +
        follow.san +
        '.'
  }
  return why
}
function render() {
  if (!lines.length) return
  $('lines').innerHTML = lines
    .map(({ pv, score }, i) => {
      const open = i === active
      return (
        '<div class="card ' +
        (open ? 'active' : '') +
        '"><button class="pick" data-i="' +
        i +
        '" aria-expanded="' +
        open +
        '">' +
        (i ? '<b>' + (i + 1) + '</b>' : '<b class="best">' + icon('star') + '</b>') +
        pv[0].san +
        (i ? '' : '<label>Best move</label>') +
        '<span title="Evaluation from White’s perspective">' +
        score +
        '</span>' +
        icon(open ? 'chevron-up' : 'chevron-down') +
        '</button>' +
        (open
          ? '<div class="info"><p>' +
            explain(pv) +
            '</p><div class="variation"><div>ENGINE LINE</div>' +
            notation(pv, $('detail').value === 'Detailed' ? 8 : 4) +
            '</div><button class="primary" id="play">' +
            icon('play') +
            'Play ' +
            pv[0].san +
            '</button></div>'
          : '') +
        '</div>'
      )
    })
    .join('')
  lucide.createIcons()
  draw()
}
$('lines').onclick = (e) => {
  const pick = e.target.closest('.pick')
  if (pick) {
    selected = null
    active = active === +pick.dataset.i ? -1 : +pick.dataset.i
    render()
  } else if (e.target.closest('#play')) play(lines[active].pv[0])
}
$('detail').onchange = () => {
  if (reviewing || strategy) analyze()
  else render()
}
$('history').onclick = (e) => {
  if (e.target.dataset.index) inspect(+e.target.dataset.index)
}
$('start').onclick = () => go(0)
$('end').onclick = () => go(moves.length)
$('next').onclick = () => go(index + 1)
$('prev').onclick = () => go(index - 1)
$('flip').onclick = () => {
  flipped = !flipped
  draw()
}
const modal = document.querySelector('dialog')
function ask(title, html, action) {
  $('ok').hidden = false
  $('ok').textContent = 'Continue'
  $('prompt').textContent = title
  $('fields').innerHTML = html
  $('error').textContent = ''
  $('ok').onclick = (e) => {
    e.preventDefault()
    try {
      action()
      modal.close()
    } catch (err) {
      $('error').textContent = err.message
    }
  }
  modal.showModal()
}
$('new').onclick = () =>
  ask('Start a new game?', 'This will replace the current move history.', () => load(''))
$('copy').onclick = async () => {
  const pgn = gamePgn()
  try {
    await navigator.clipboard.writeText(pgn)
    $('copy').innerHTML = icon('check')
    lucide.createIcons()
    setTimeout(() => {
      $('copy').innerHTML = icon('copy')
      lucide.createIcons()
    }, 1500)
  } catch {
    ask('Game PGN', '<textarea readonly id="export"></textarea>', () => {})
    $('export').value = pgn
  }
}

function selectTool(next) {
  view = next
  for (const tab of document.querySelectorAll('[data-view]')) {
    const shown = tab.dataset.view === view
    tab.setAttribute('aria-pressed', shown)
    $(tab.dataset.view).hidden = !shown
  }
  $('settings').hidden = view === 'report'
}
for (const tab of document.querySelectorAll('[data-view]')) {
  tab.onclick = () => {
    selectTool(tab.dataset.view)
    if (view === 'report') paintReport()
    if (view === 'coach') refreshChat()
    draw()
  }
}
function inspect(ply) {
  selectTool('analysis')
  strategy = false
  go(ply, true)
}
$('strategy').onclick = () => switchView(false, true)

async function threats(board) {
  const position = opponentPosition(board)
  if (!position)
    return {
      text: board.inCheck()
        ? 'Your king is in check. Answer the check first.'
        : 'The game is over.',
    }
  if (position.isGameOver()) return { text: 'No immediate threat found.' }
  const result = await evaluate('', true, position.fen())
  const line = parseLine(result.split('\n')[0], position.fen())
  const [move] = line.pv
  const who = color(move.color)
  const intro =
    'If ' + color(board.turn()) + ' lost a tempo, ' + who + ' could play ' + move.san + '. '
  if (move.san.endsWith('#')) return { move, text: intro + 'That would be checkmate.' }
  const motif = motifs(line.pv)[0]
  if (motif) return { move, text: intro + motif.text }
  if (move.captured)
    return { move, text: intro + 'This takes the ' + names[move.captured] + ' on ' + move.to + '.' }
  if (move.san.includes('+')) return { move, text: intro + 'The check would demand a response.' }
  const next = new Chess(move.after)
  const targets = SQUARES.filter(
    (s) => next.get(s)?.color === board.turn() && next.attackers(s, move.color).includes(move.to),
  )
  if (targets.length)
    return {
      move,
      text:
        intro +
        'From ' +
        move.to +
        ', the ' +
        names[move.piece] +
        ' attacks the ' +
        names[next.get(targets[0]).type] +
        ' on ' +
        targets[0] +
        '.',
    }
  return { move, text: intro + 'The top line starts without a check or capture.' }
}
function showIdeas(threat) {
  const main = lines[0]
  const themes = motifs(main.pv)
  $('ideas').innerHTML = `
    <div class="danger"><h3>Opponent’s idea</h3><p>${threat.text}</p></div>
    <div class="instead"><h3>Plan for ${color(game.turn())}</h3>
    <p>${plan(lines)}</p></div>
    ${themes.map((pattern) => '<h3>' + pattern.name + '</h3><p>' + pattern.text + '</p>').join('')}
    <div class="variation"><div>MAIN LINE</div>${notation(main.pv, $('detail').value === 'Brief' ? 4 : 8)}</div>
    <button id="seeLine">Explore ${main.pv[0].san}</button>`
  $('seeLine').onclick = () => switchView(false)
}

function gamePgn() {
  if (originalPgn) return originalPgn
  const copy = new Chess()
  moves.forEach((move) => copy.move(move))
  return copy.pgn()
}
function resetReport() {
  generation++
  running = false
  summary = []
}
function moveNumber(n) {
  return Math.ceil(n / 2) + (n % 2 ? '. ' : '... ')
}
async function reviewPosition(history, board) {
  if (board.isGameOver()) return []
  return search(history, board.fen())
}
async function analyzeGame() {
  if (running) {
    generation++
    running = false
    paintReport()
    return
  }
  const token = ++generation
  running = true
  paintReport()
  try {
    const board = new Chess()
    const history = moves.slice(0, summary.length)
    history.forEach((move) => board.move(move))
    let previous = await reviewPosition(history, board)
    for (let i = history.length; i < moves.length && token === generation; i++) {
      const move = moves[i]
      board.move(move)
      history.push(move)
      const next = await reviewPosition(history, board)
      if (token !== generation) return
      const verdict = previous.length
        ? assess(move, previous, next[0], board)
        : { label: 'Draw available', tone: 'neutral' }
      summary.push({
        label: verdict.label,
        tone: verdict.tone,
        best: previous[0]?.pv[0].san,
        reply: next[0]?.pv[0].san,
        score: next[0]?.score || gameResultFor(board),
      })
      previous = next
      paintReport()
    }
  } catch (err) {
    if (token !== generation) return
    running = false
    paintReport()
    $('progress').textContent = 'Search interrupted. Resume from move ' + (summary.length + 1) + '.'
    return
  }
  if (token === generation) {
    running = false
    paintReport()
  }
}
function gameResultFor(board) {
  return board.isCheckmate() ? 'Mate' : 'Draw'
}
function paintReport() {
  const total = moves.length
  const count = summary.length
  const finished = total && count === total
  $('meter').max = total || 1
  $('meter').value = count
  $('meter').hidden = !total
  $('run').disabled = !total
  $('save').disabled = !total || running
  $('run').textContent = running
    ? 'Pause'
    : finished
      ? 'Review again'
      : count
        ? 'Resume'
        : 'Analyze game'
  $('save').textContent = 'Save to library'
  $('progress').textContent = total
    ? (gameName ? gameName + ' · ' : '') +
      count +
      ' of ' +
      total +
      ' moves reviewed. Select a move to explore the position.'
    : 'Play a move or import a game to begin.'
  const results = $('results')
  results.replaceChildren()
  if (!count) return
  const tally = document.createElement('div')
  tally.className = 'tally'
  for (const side of ['w', 'b']) {
    const grades = summary.filter((_, i) => moves[i].color === side)
    const bad = grades.filter((m) => m.tone === 'bad').length
    const warn = grades.filter((m) => m.tone === 'warn').length
    const box = document.createElement('div')
    box.textContent = color(side) + ' · ' + bad + ' critical, ' + warn + ' to check'
    tally.append(box)
  }
  results.append(tally)
  const list = document.createElement('div')
  list.className = 'grades'
  const ordered = summary.map((grade, i) => ({ grade, i }))
  const priority = { bad: 0, warn: 1, neutral: 2, good: 3 }
  const severity = (grade) =>
    ['Allows mate', 'Missed mate'].includes(grade.label)
      ? -2
      : grade.label === 'Blunder'
        ? -1
        : priority[grade.tone]
  ordered.sort((a, b) => severity(a.grade) - severity(b.grade))
  for (const { grade, i } of ordered) {
    const button = document.createElement('button')
    button.onclick = () => inspect(i + 1)
    for (const value of [moveNumber(i + 1) + moves[i].san, grade.label, grade.score]) {
      const span = document.createElement('span')
      span.textContent = value
      button.append(span)
    }
    button.children[1].className = 'verdict ' + grade.tone
    if (grade.best)
      button.title = 'Best: ' + grade.best + (grade.reply ? ' · Reply: ' + grade.reply : '')
    list.append(button)
  }
  results.append(list)
}
$('run').onclick = () => {
  if (summary.length === moves.length) resetReport()
  analyzeGame()
}

const storageKey = 'knightwise.games.v1'
function savedGames() {
  const games = JSON.parse(localStorage.getItem(storageKey) || '[]')
  return Array.isArray(games) ? games : []
}
$('save').onclick = () => {
  try {
    const pgn = gamePgn()
    const saved = savedGames().filter((g) => g.pgn !== pgn)
    saved.unshift({
      pgn,
      summary,
      name:
        gameName ||
        moves
          .slice(0, 6)
          .map((m) => m.san)
          .join(' '),
      date: new Date().toLocaleString(),
    })
    localStorage.setItem(storageKey, JSON.stringify(saved))
    $('save').textContent = 'Saved'
  } catch {
    $('progress').textContent = 'Storage unavailable or full. Copy the PGN to keep the game.'
  }
}
$('library').onclick = () => {
  ask(
    'Game library',
    '<p>Saved in this browser on this device.</p><div id="saved"></div>',
    () => {},
  )
  $('ok').hidden = true
  try {
    const saved = savedGames()
    if (!saved.length) $('saved').textContent = 'Use Save to library in Game review to keep a game.'
    for (const record of saved) {
      const row = document.createElement('div')
      row.className = 'row'
      const open = document.createElement('button')
      open.textContent = record.name + ' · ' + record.summary.length + ' reviewed · ' + record.date
      open.onclick = () => {
        try {
          load(record.pgn)
          summary = record.summary.slice(0, moves.length)
          selectTool('report')
          paintReport()
          draw()
          modal.close()
        } catch (err) {
          $('error').textContent = err.message
        }
      }
      const remove = document.createElement('button')
      remove.textContent = 'Delete'
      remove.onclick = () => {
        if (!confirm('Remove this game from your library?')) return
        try {
          localStorage.setItem(
            storageKey,
            JSON.stringify(savedGames().filter((g) => g.pgn !== record.pgn)),
          )
          row.remove()
        } catch {
          $('error').textContent = 'Could not update library.'
        }
      }
      row.append(open, remove)
      $('saved').append(row)
    }
  } catch {
    $('error').textContent = 'Browser storage is unavailable.'
  }
}

$('import').onclick = () => {
  ask(
    'Import game',
    `
    <label>Source<select id="provider">
      <option value="pgn">Paste or upload PGN</option>
      <option value="lichess">Lichess</option><option value="chess">Chess.com</option>
    </select></label>
    <div id="paste">
      <textarea id="pgn" aria-label="PGN" placeholder="1. e4 e5 2. Nf3 Nc6"></textarea>
      <input type="file" accept=".pgn,.txt" id="upload" aria-label="Choose PGN file">
      <button type="button" id="example">Use Italian Game example</button>
    </div>
    <div id="remote" hidden>
      <input id="player" aria-label="Game link or username">
      <input id="month" type="month" aria-label="Game month" value="${new Date().toISOString().slice(0, 7)}">
      <button type="button" id="getGames">Find games</button>
      <select id="gameOptions" hidden aria-label="Choose game"></select>
    </div>`,
    () => {
      const text =
        $('provider').value === 'pgn'
          ? $('pgn').value.trim()
          : matches[$('gameOptions').selectedIndex]?.pgn
      if (!text) throw Error('Choose a completed game first.')
      load(text)
    },
  )
  $('ok').textContent = 'Import'
  let matches = [],
    ticket = 0
  const provider = $('provider'),
    upload = $('upload'),
    find = $('getGames')
  function clear() {
    ticket++
    matches = []
    $('gameOptions').hidden = true
    $('gameOptions').replaceChildren()
    $('error').textContent = ''
    find.disabled = false
    find.textContent = 'Find games'
  }
  provider.onchange = () => {
    clear()
    $('paste').hidden = provider.value !== 'pgn'
    $('remote').hidden = provider.value === 'pgn'
    $('player').value = ''
    $('player').placeholder =
      provider.value === 'chess' ? 'Chess.com username' : 'Lichess link or game ID'
    $('month').hidden = provider.value !== 'chess'
  }
  $('player').oninput = $('month').oninput = clear
  $('example').onclick = () => {
    $('pgn').value = sample
  }
  upload.onchange = async () => {
    const file = upload.files[0]
    if (!file) return
    if (file.size > 500000) {
      $('error').textContent = 'Choose a single game under 500 KB.'
      return
    }
    try {
      const data = await file.text()
      if (upload.isConnected && upload.files[0] === file) $('pgn').value = data
    } catch {
      if (upload.isConnected) $('error').textContent = 'Unable to read file.'
    }
  }
  find.onclick = async () => {
    clear()
    const request = ticket
    find.disabled = true
    find.textContent = 'Searching…'
    try {
      const result = await fetchGames(provider.value, $('player').value, $('month').value)
      if (request !== ticket || !find.isConnected) return
      matches = result
      for (const game of result) $('gameOptions').add(new Option(game.label))
      $('gameOptions').hidden = false
    } catch (err) {
      if (request === ticket && find.isConnected)
        $('error').textContent =
          err.name === 'Error'
            ? err.message
            : 'Provider unavailable. Try again or import the downloaded PGN.'
    } finally {
      find.disabled = false
      find.textContent = 'Find games'
    }
  }
}

const remoteAvailable = Boolean(document.querySelector('meta[name="hosted-coach"]'))
const remoteToggle = document.createElement('input')
if (remoteAvailable) {
  const option = document.createElement('label')
  remoteToggle.type = 'checkbox'
  option.append(
    remoteToggle,
    ' Use OpenAI for follow-ups. Sends your question, recent chat and position.',
  )
  $('coachType').after(option)
}

function refreshChat() {
  const log = $('conversation')
  log.replaceChildren()
  for (const message of chat) {
    const bubble = document.createElement('p')
    bubble.className = message.role
    bubble.textContent = message.text
    log.append(bubble)
  }
  if (!chat.length)
    log.textContent =
      'Ask about a candidate move, a threat or the plan for ' + color(game.turn()) + '.'
  log.scrollTop = log.scrollHeight
  $('query').disabled = $('question').querySelector('button').disabled =
    chat.at(-1)?.waiting === true
}

function findMove(text, board) {
  const legal = board.moves({ verbose: true })
  const tokens =
    text.match(
      /\b(?:[a-h][1-8][a-h][1-8][qrbn]?|[KQRBN]?[a-h1-8]?x?[a-h][1-8](?:=[QRBN])?|O-O(?:-O)?)\b/gi,
    ) || []
  for (const token of tokens) {
    const match = legal.find(
      (m) =>
        m.lan === token.toLowerCase() ||
        m.san.replace(/[+#]/g, '').toLowerCase() === token.toLowerCase(),
    )
    if (match) return match
  }
  return tokens.length ? null : undefined
}

async function coachAnswer(text, version) {
  const board = game
  const history = moves.slice(0, index)
  const played = history.at(-1)
  const current = board.isGameOver() ? [] : await search(history, board.fen())
  if (version !== positionId) return ''
  const best = current[0]
  if (/last move|mistake|blunder|went wrong|my move|bad move/i.test(text)) {
    if (!played) return 'Play a move first so I can compare it with the alternatives.'
    const previous = await search(history.slice(0, -1), played.before)
    const verdict = assess(played, previous, best, board)
    const better = previous[0].pv[0]
    const suggestion =
      better.lan === played.lan
        ? ''
        : ' Consider ' + better.san + ' instead. ' + explain(previous[0].pv)
    return (
      played.san +
      ' — ' +
      verdict.label +
      '. ' +
      (best ? describeReply(played, best.pv[0], better) : gameResultFor(board) + '.') +
      suggestion
    )
  }
  if (!best) return gameResult() + '. Select an earlier move to explore alternatives.'
  const candidate = findMove(text, board)
  if (candidate === null)
    return (
      'I couldn’t match that to a legal move for ' +
      color(board.turn()) +
      '. Try standard notation such as Nf3 or enter both squares, like g1f3.'
    )
  if (candidate) {
    const trial = new Chess()
    history.forEach((m) => trial.move(m))
    trial.move(candidate)
    const reply = trial.isGameOver()
      ? null
      : (await search([...history, candidate], trial.fen()))[0]
    const verdict = assess(candidate, current, reply, trial)
    const reason = reply
      ? describeReply(candidate, reply.pv[0], best.pv[0])
      : gameResultFor(trial) + '.'
    const comparison =
      best.pv[0].lan === candidate.lan ? '' : ' Stockfish prefers ' + best.pv[0].san + '.'
    return (
      candidate.san +
      ' — ' +
      verdict.label +
      '. ' +
      explain([candidate, ...(reply?.pv || [])]) +
      ' ' +
      reason +
      comparison
    )
  }
  if (/threat|danger|opponent|defend|watch out/i.test(text)) return (await threats(board)).text
  if (/plan|strategy|positional|attack|long.term/i.test(text))
    return plan(current) + ' Sample line: ' + notation(best.pv, 8) + '.'
  if (/tactic|fork|skewer|pin|overload|discover/i.test(text)) {
    for (const { pv } of current) {
      const idea = motifs(pv)[0]
      if (idea) return pv[0].san + ' — ' + idea.name + '. ' + idea.text
    }
    return (
      'I found no clear fork, pin, skewer, discovered attack or overloaded defender in the candidate first moves. Start with ' +
      best.pv[0].san +
      '. ' +
      explain(best.pv)
    )
  }
  if (/winning|better|evaluat|score|ahead/i.test(text)) {
    const leader = best.amount > 0 ? 'White' : 'Black'
    return best.type === 'mate'
      ? leader + ' can force mate in ' + Math.abs(best.amount) + '.'
      : 'Stockfish scores this position ' +
          best.score +
          ' from White’s perspective. ' +
          (Math.abs(best.amount) < 30
            ? 'The evaluation is close to even.'
            : leader + ' has the higher evaluation.')
  }
  if (/best|why|should|suggest|recommend|line|next|alternative|what.*play/i.test(text)) {
    const choice = /second|alternative/i.test(text) ? current[1] || best : current[active] || best
    const line = /best/i.test(text) ? best : choice
    return line.pv[0].san + ' — ' + explain(line.pv) + ' Sample line: ' + notation(line.pv, 6) + '.'
  }
  // An installed browser model can answer open-ended follow-ups without a key.
  if (
    !remoteToggle.checked &&
    globalThis.LanguageModel &&
    (await LanguageModel.availability()) === 'available'
  ) {
    const session = await LanguageModel.create()
    try {
      const facts = current.map(
        (line) => line.score + ' ' + notation(line.pv, 6) + ' ' + explain(line.pv),
      )
      return await session.prompt(
        'You are a concise chess coach. Only cite moves in these Stockfish lines. Scores favor White when positive. Acknowledge uncertainty. Board: ' +
          board.fen() +
          ' Lines: ' +
          facts.join(' | ') +
          ' Recent exchange: ' +
          chat
            .slice(-6, -2)
            .map((m) => m.text)
            .join(' / ') +
          ' Question: ' +
          text,
      )
    } finally {
      session.destroy()
    }
  }
  return (
    'I can analyze a legal move, compare alternatives, check threats or explain a plan. Try “What if I play ' +
    best.pv[0].san +
    '?”'
  )
}

async function askCoach(text) {
  if (!text || chat.at(-1)?.waiting) return
  const version = positionId
  const answer = { role: 'answer', text: 'Analyzing…', waiting: true }
  chat.push({ role: 'user', text }, answer)
  refreshChat()
  try {
    answer.text = await coachAnswer(text, version)
    if (version === positionId && remoteToggle.checked && lines.length) {
      const body = JSON.stringify({
        question: text,
        detail: $('detail').value,
        board: game.fen(),
        evidence: answer.text,
        lines: lines.map((line) => line.score + ' ' + notation(line.pv, 8)),
        history: chat.slice(-6, -2).map((entry) => entry.text.slice(0, 400)),
      })
      try {
        const response = await fetch('/coach', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body,
        })
        if (response.ok) answer.text = await response.text()
        else
          answer.text +=
            '\n\n' +
            (response.status === 429
              ? 'Monthly request limit reached.'
              : 'OpenAI unavailable. Showing the Stockfish response.')
      } catch {
        answer.text += '\n\nOpenAI unavailable. Showing the Stockfish response.'
      }
    }
  } catch {
    answer.text = 'I couldn’t finish this search. Try the position again.'
  }
  if (version !== positionId) return
  answer.waiting = false
  refreshChat()
}
$('question').onsubmit = (e) => {
  e.preventDefault()
  askCoach($('query').value.trim())
  $('query').value = ''
}
$('topics').onclick = (e) => {
  if (e.target.matches('button')) askCoach(e.target.textContent)
}
lucide.createIcons()
load(sample)
