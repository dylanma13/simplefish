// Original teaching notes. Each row binds to a full diagram and a move,
// including turn, castling rights and legal en passant. Validate the
// optional example with strict SAN and index it by the first response.
import { Chess } from 'chess.js'
import { writeFileSync } from 'node:fs'
const entries = `
d4|Keep a pawn in the center|The queen on d1 backs up d4 along the open file behind it. White takes space, controls e5 and clears a diagonal for the c1 bishop.|d5 c4|The c-pawn challenges Black’s center without putting the d4-pawn at risk in a direct trade.
c4|Fight for d5 from the flank|The c-pawn covers d5. White can develop the knight to c3 and put more pressure on that square before choosing where the d-pawn belongs.|e5 Nc3 Nf6 g3|White intends to put the bishop on g2. Its long diagonal crosses d5 as well.
Nf3|Keep the central pawns flexible|The knight covers e5 and d4 and clears g1 for castling. White can still choose a center with d4, or use c4 to challenge a pawn on d5.|d5 c4|White challenges the d-pawn from the side and keeps the e-pawn flexible.
e4 c5|Trade a flank pawn for the center|Black’s c-pawn attacks d4. If White builds a center with d4, Black can trade the c-pawn for White’s d-pawn and keep both central pawns.|Nf3 d6 d4 cxd4 Nxd4|White gets an active knight on d4. Black gets a half-open c-file and a potential target on c2.
e4 e5|Contest d4 right away|Black occupies e5, covers d4 and opens the f8 bishop’s diagonal. White can now develop with an attack on e5, so Black has to decide how to meet it.|Nf3 Nc6|The knight protects e5 and controls d4 at the same time.
e4 e5 Nf3|Develop with a threat|Nf3 attacks e5, covers d4 and moves the knight out of the way of castling. Black can defend the pawn or counterattack White’s e4-pawn.|Nf6 Nxe5 d6|Black can chase the knight before trying to recover the pawn on e4.
e4 e5 Nf3 Nc6|Defend e5 and cover d4|The knight protects the e5-pawn without closing the f8 bishop’s diagonal. It also makes d4 harder for White to occupy without a trade.|Bb5 a6 Ba4|White puts pressure on the defender of e5. Black gains space by making the bishop choose a square.
e4 e5 Nf3 Nf6|Answer a threat with a threat|Black answers by attacking e4. White can take on e5, but Black can drive the knight away before recovering the pawn.|Nxe5 d6 Nf3 Nxe4|The exchange leaves Black’s knight on e4. White can challenge it with d4 and Bd3.
e4 e5 Nf3 Nf6 Nxe5 d6|Chase the knight before taking back|The d-pawn attacks the knight on e5. This matters because an immediate exchange of e-pawns would leave Black’s knight exposed to Qe2 along the e-file.|Nf3 Nxe4|Now the white knight is back on f3, so it cannot uncover the same queen attack by moving away from e5.
e4 e5 Nf3 Nc6 Bb5|Question the defender of e5|Bb5 attacks the knight on c6, the only defender of the pawn on e5. The knight on f3 already attacks that pawn. After …a6 the bishop can retreat to a4 or trade on c6.|a6 Bxc6 dxc6 Nxe5 Qd4|Black’s queen attacks both the knight on e5 and the pawn on e4, so the exchange does not secure an extra pawn.
e4 e5 Nf3 Nc6 Bb5 a6|Create the option of …b5|The a-pawn attacks the bishop and supports a later …b5. Black keeps the choice of chasing the bishop again or developing first.|Ba4 Nf6 O-O Be7 Re1 b5|Black waits until the rook defends e4 before driving the bishop away from the knight on c6.
e4 e5 Nf3 Nc6 Bb5 a6 Ba4|Keep the bishop and its pressure|Ba4 preserves the bishop pair and keeps the c6-knight under attack along a4–b5–c6. Black can interrupt the diagonal with …b5, but that advances another queenside pawn.
e4 e5 Nf3 Nc6 Bb5 Nf6|Make White decide about e4|The knight attacks e4 and clears g8 for castling. In the Berlin, White can allow the capture and use the open e-file to regain the pawn.|O-O Nxe4 d4 Nd6 Bxc6 dxc6 dxe5|White recovers the pawn on e5 and leaves Black with doubled c-pawns. Black keeps both bishops.
e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1|Remove the counterattack on e4|Re1 protects e4. That changes the tactics of Bxc6 followed by Nxe5, because a queen on d4 can no longer win the e4-pawn back for free.|b5 Bb3|Black cuts off the bishop’s attack on c6 and gains queenside space.
e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3|Make room for the Spanish bishop|c3 supports d4 and clears c2. A later d4 attacks the pawn on e5. If the c6-knight goes to a5 to chase the bishop, White can retreat it to c2 and keep the pair.
e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3|Prepare d4 without a pin|The h-pawn controls g4. Once White plays d4, …Bg4 could pin the f3-knight to the queen and weaken its support of the center. White takes that option away.
e4 e5 Nf3 Nc6 d4|Open the game for the pieces|White challenges e5 before moving the f1 bishop. Exchanging the pawns lets the knight on f3 reach d4, but Black gets open lines for development too.|exd4 Nxd4 Nf6|Black attacks e4 before White has consolidated the center.
e4 e5 Nf3 Nc6 Bc4 Nf6|Put pressure on e4|The knight develops with an attack on e4. The drawback is that it blocks the queen’s route from d8 to g5, making the knight jump to g5 possible.|Ng5 d5 exd5 Na5|Black blocks the diagonal toward f7 and then attacks the bishop that supports the knight’s threat.
e4 e5 Nf3 Nc6 Bc4 Nf6 d3|Close the door on …Nxe4|The d-pawn protects e4 and releases the c1 bishop. In return, White postpones the more ambitious d4 break and leaves the center closed for now.
e4 e5 Nf3 Nc6 Bc4 Bc5 d3|Support e4 before castling|The d-pawn protects e4 against a future …Nf6 and clears the diagonal for the c1 bishop. White can prepare d4 later with c3 and Re1.
e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6|Counter in the center|White’s c-pawn is ready to support d4. Black develops the knight with an attack on e4 so that opening the center will involve threats against both sides.|d4 exd4 cxd4 Bb4+|The check gives Black a tempo to develop pressure before White can enjoy the two pawns on d4 and e4.
e4 c5 Nf3|Prepare the open Sicilian|The knight is ready to recapture on d4 if Black trades the c-pawn. White can then bring a piece to the center without exposing the queen to a developing attack.|d6 d4 cxd4 Nxd4|White’s knight takes up an active post. Black still has both central pawns.
e4 c5 Nf3 d6|Keep a white pawn off e5|The d-pawn controls e5 so that …Nf6 will attack e4 without being chased immediately by e5. Black also opens the c8 bishop’s diagonal.|d4 cxd4 Nxd4 Nf6|The knight attacks the e4-pawn, encouraging White to defend it with Nc3.
e4 c5 Nf3 Nc6|Bring another attacker to d4|The c5-pawn and c6-knight both control d4. If White pushes there, Black can trade the c-pawn and put pressure on the recapturing piece.
e4 c5 Nf3 e6|Prepare a central break|The e-pawn controls d5 and frees the dark-squared bishop. Black can choose when to play …d5 rather than committing the d-pawn to d6.
e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6|Keep pieces off b5|The a-pawn takes b5 away from both white knights and the f1 bishop. That gives Black room to prepare …e5 without an immediate knight jump to b5, or to expand with …b5.|Be3 e5 Nb3|Black gains time against the knight on d4. The trade-off is a hole on d5 that Black’s e-pawn can no longer cover.
e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3|Set up opposite-wing play|Be3 supports d4 and clears c1. White can move the queen to d2 and castle long, leaving the kingside pawns free to advance.|e5 Nb3 Be6|After retreating, White can fight for d5, the square Black gave up by advancing the e-pawn.
e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5|Win time but concede d5|The e-pawn attacks the knight on d4 and takes space. Black’s c-pawn is gone, so neither the c-pawn nor the e-pawn can ever drive a white knight off d5.|Nb3 Be6|The bishop on e6 covers d5 with a piece, making it harder for White to establish an outpost.
e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6|Aim the bishop down the long diagonal|Black plans …Bg7 and kingside castling. The knight on f6 blocks that bishop for now, but moving the knight later can uncover pressure on d4 and the c3-knight.|Be3 Bg7 f3|White secures e4 and prevents …Ng4 from harassing the bishop on e3.
e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be3 Bg7 f3|Keep the bishop on e3|The pawn takes g4 away from Black’s knight and adds a defender to e4. White can set up Qd2 and long castling before pushing the g- and h-pawns.
e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5|Drive the knight out of the center|The e-pawn gains a tempo against d4. Since the c-pawn has already been exchanged, Black accepts a permanent weakness on d5 in return for active pieces.|Ndb5 d6 Bg5|White pressures d6 and pins the f6-knight to the queen, removing some of Black’s control of d5.
e4 c5 Nf3 Nc6 Bb5|Challenge the knight before playing d4|The bishop attacks the c6-knight that controls d4. White may trade bishop for knight to damage Black’s pawn structure and play against fixed targets.|g6 Bxc6 dxc6 d3|Black has the bishop pair and an open d-file for the queen, while White can target the doubled c-pawns.
e4 c5 c3|Recapture on d4 with a pawn|White prepares d4 so that …cxd4 can be met by cxd4, retaining two central pawns. The price is that the b1-knight loses its usual square on c3.|d5 exd5 Qxd5|Black’s queen can stand in the center because White cannot develop with Nc3 to chase it.
e4 c5 Nc3|Keep the d-pawn at home for now|The knight supports e4 and controls d5. White can choose a closed setup with g3 and Bg2 or return to an open Sicilian with Nf3 and d4.
e4 e6 d4 d5|Challenge e4 with support|The pawn on e6 backs up d5. Black is ready to exchange on e4 or let White advance, when the base of the white pawn chain becomes a target.|e5 c5|Black goes after d4, the pawn supporting e5.
e4 e6 d4 d5 e5|Gain space on the kingside|The e5-pawn controls f6, so Black’s g8-knight loses its natural developing square. The pawn on d4 supports e5 and becomes a target for …c5.
e4 e6 d4 d5 e5 c5|Attack the base of the chain|With …c5 Black attacks d4, the base of White’s pawn chain. Exchanging the c-pawn for the d-pawn would remove a defender of e5.|c3 Nc6 Nf3 Qb6|Black brings the knight and queen into the fight for d4. The queen also looks down the b-file at b2.
e4 e6 d4 d5 e5 c5 c3|Keep a pawn on d4|c3 reinforces d4, which supports e5. If Black trades with …cxd4, White can recapture with cxd4 and keep the center intact.
e4 e6 d4 d5 Nc3 Bb4|Pin the defender of e4|The c3-knight protects e4. By pinning it to the king, Black increases the pressure on e4 without moving a central pawn.|e5 c5 a3 Bxc3+ bxc3|Black gives up a bishop for the knight and leaves White doubled c-pawns. White keeps the bishop pair and a broad center.
e4 e6 d4 d5 Nd2|Avoid the Winawer pin|The knight protects e4 while leaving c3 free. A pin from b4 can be answered with c3, but the knight on d2 temporarily shuts in the c1 bishop.
e4 c6|Prepare …d5 without blocking the bishop|The c-pawn supports …d5. Unlike a pawn on e6, it leaves the c8 bishop free to develop before Black closes the light squares.|d4 d5 e5 Bf5|The bishop gets outside the pawn chain before Black plays …e6.
e4 c6 d4 d5 e5 Bf5|Develop before closing the chain|Bf5 puts the light-squared bishop outside the pawn chain before …e6. From f5 it also watches c2 along the diagonal through e4 and d3.
e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5|Develop with tempo|The bishop attacks the knight on e4, so Black can develop the bishop before committing to …e6.|Ng3 Bg6|White gains a tempo against the bishop but the knight has moved away from the center.
e4 c6 d4 d5 exd5 cxd5 c4|Challenge the d5-pawn now|The c-pawn attacks d5. White accepts the possibility of an isolated d-pawn in return for open lines and fast development.|Nf6 Nc3 e6 Nf3|Both sides bring pieces toward the center before deciding who should exchange first.
e4 d5|Force an early decision on e4|Black immediately challenges e4, counting on activity after an exchange. A queen recapture restores the material but lets White attack the queen while developing.|exd5 Qxd5 Nc3|White brings the knight into play with tempo and makes the queen move again.
e4 Nf6|Invite the pawn forward|Black attacks e4, inviting e5. The knight will lose time retreating, but Black intends to challenge the advanced pawns with …d6.|e5 Nd5 d4 d6|Black attacks the tip of the pawn chain before White can consolidate the extra space.
e4 d6|Make room for …Nf6|The pawn on d6 keeps White from chasing a knight on f6 with an unprotected e5. Black lets White build a center, then plans to challenge it with …e5 or …c5.
e4 g6|Put the center under long-range pressure|Black prepares …Bg7. The bishop will point through f6 and e5 toward d4, allowing Black to attack the center from a distance.
d4 d5|Contest the center with a pawn|The d5-pawn controls e4. White can no longer build a two-pawn center with e4 without allowing a capture.|c4 e6 Nc3|White attacks d5 with a flank pawn. Black’s e-pawn supports d5 but limits the c8 bishop.
d4 d5 c4|Pull the d-pawn away from the center|The pawn on c4 challenges d5. If Black takes, the d5-pawn stops controlling e4 and White can try to occupy more of the center.|dxc4 e3|Opening the f1 bishop’s diagonal gives White a way to recover the pawn on c4.
d4 d5 c4 e6|Keep a pawn on d5|The e-pawn supports d5. If White captures, Black can replace the d-pawn with the e-pawn and keep control of e4. The cost is a restricted bishop on c8.|Nc3 Nf6 Bg5|White adds pressure to d5, then pins its defender on f6 to the queen.
d4 d5 c4 c6|Support d5 and keep the bishop free|The c-pawn backs up d5 and leaves the c8 bishop free to develop. The drawback is that the b8-knight can no longer use c6.|Nf3 Nf6 Nc3 dxc4|Once White has developed both knights, Black can take on c4 and consider holding the pawn with …b5.
d4 d5 c4 dxc4|Give up central space for activity|Taking on c4 gives White more freedom to play e4. Black can use the time White spends recovering the pawn to develop and attack d4 with …c5.|e3 Nf6 Bxc4|White recovers the pawn with the bishop. Black’s knight already controls e4.
d4 d5 c4 e6 Nc3 Nf6 Bg5|Pin a defender of d5|The bishop looks through the knight on f6 to Black’s queen. The knight still guards d5, but moving it now exposes the queen.|Be7 e3 O-O|The bishop on e7 breaks the pin to the queen and clears f8 for castling.
d4 d5 c4 e6 Nc3 Nf6 cxd5 exd5|Create an asymmetric queenside|Black restores the pawn on d5 and opens the diagonal for the c8 bishop. White has a half-open c-file and two queenside pawns against three. Advancing b4 and b5 can leave a target on c6 once Black plays …c6.
d4 d5 c4 e6 Nc3 Nf6 cxd5 exd5 Bg5|Apply pressure before developing the king’s bishop|The bishop pins the f6-knight to the queen. White can play e3 next without trapping the bishop behind the pawn chain.
d4 d5 c4 e6 Nc3 Nf6 Nf3 Be7 Bg5 O-O e3 Nbd7|Reinforce the knight on f6|The d7-knight supports f6 and leaves the c-pawn free to challenge d4. Black still needs to find a route for the bishop on c8.
d4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4|Stop the pawn from being reinforced|The a-pawn attacks b5, so Black cannot safely use a pawn on b5 to protect c4 without allowing an exchange. White plans e3 and Bxc4.|Bf5 e3 e6 Bxc4|Black develops the light-squared bishop before playing …e6. White recovers the pawn with a developing move.
d4 d5 c4 c6 Nf3 Nf6 Nc3 e6|Build a solid center at a cost|The c6- and e6-pawns both support d5. The bishop on c8 is shut in, so Black often frees it by trading on c4 and advancing the queenside pawns.|e3 Nbd7 Bd3 dxc4 Bxc4 b5|Black waits for the bishop to move to d3, then gains time against it with …b5 after it recaptures.
d4 d5 c4 c6 Nf3 Nf6 Nc3 e6 e3 Nbd7 Bd3 dxc4 Bxc4 b5|Gain time for the …c5 break|The b-pawn attacks the bishop on c4 and clears b7 for the c8 bishop. Black can use the bishop retreat to prepare …c5, challenging d4.|Bd3 a6 e4 c5|The a-pawn protects b5. Black attacks the center before White can settle the pawns on d4 and e4.
d4 d5 Bf4|Develop the bishop outside the pawn chain|White gets the bishop to f4 before e3 closes its route. From f4 it controls e5, a square White often wants for a knight. Moving the bishop leaves b2 less well protected.
d4 Nf6|Control e4 with a piece|The knight prevents an easy e4 and keeps Black’s d- and e-pawns flexible. White can support e4 with Nc3 or prepare a quieter setup with Nf3.
d4 Nf6 c4|Control d5 without fixing the e-pawn|The c-pawn takes space on the queenside and controls d5. White leaves c3 available for the knight, where it would help prepare e4.
d4 Nf6 c4 e6 Nc3 Bb4|Make e4 harder to play|The bishop pins the knight on c3 to the king. That knight cannot legally recapture on e4, so the f6-knight can contest the square without help from a pawn.|e3 O-O Bd3 d5|White opens a diagonal for the bishop and Black chooses a pawn foothold on d5.
d4 Nf6 c4 e6 Nc3 Bb4 Qc2|Prepare a queen recapture on c3|The queen guards c3. If Black gives up the bishop for the knight, White can take back without doubling the c-pawns. The queen also supports e4.
d4 Nf6 c4 e6 Nc3 Bb4 e3|Open the way to d3|The e-pawn supports d4 and clears e2 for the f1 bishop. Reaching d3 would put the bishop on the diagonal toward h7, but the c1 bishop will need a different route.
d4 Nf6 c4 e6 Nf3|Avoid the pin on c3|The knight supports d4. By delaying Nc3, White denies Black the immediate chance to pin that knight with …Bb4 and double the c-pawns.
d4 Nf6 c4 e6 Nf3 b6|Use the bishop to fight for e4|Black prepares …Bb7. If the f6-knight moves, the bishop will still contest e4 along the long diagonal, making a broad white center harder to build.
d4 Nf6 c4 e6 Nf3 d5 g3|Aim at the queenside from g2|White prepares Bg2. The f3-knight is in the way for now. Once it moves, the bishop can pressure d5 and, if the center opens, b7 and the rook on a8.|dxc4 Bg2|White develops before recovering the pawn. Black must account for the long diagonal when deciding whether to defend c4.
d4 Nf6 c4 g6|Prepare to challenge the center from g7|Black prepares …Bg7 and castling. White can occupy the center, but Black keeps the choice of attacking it immediately with …d5 or building toward …e5.
d4 Nf6 c4 g6 Nc3 d5|Invite a center that can be attacked|Black challenges c4 at once. After exchanges White can build a broad pawn center, but the bishop on g7 and a later …c5 can both attack d4.|cxd5 Nxd5 e4 Nxc3 bxc3 Bg7|White has pawns on c3, d4 and e4. The bishop on g7 already points at d4 through the now empty f6-square.
d4 Nf6 c4 g6 Nc3 Bg7 e4|Occupy the center before Black strikes|The c3-knight supports e4. White has a broad pawn center, so the next task is to develop the kingside before Black can undermine d4.|d6 Nf3 O-O Be2 e5|Black uses the e-pawn to attack d4. White now has to decide whether to close the center or keep the tension.
d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 f3|Give e4 a second defender|The f-pawn backs up e4 and controls g4, preparing Be3 without a knight attack from g4. The trade-off is that the g1-knight has lost its usual developing square.
d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5|Challenge the front of White’s center|Black attacks d4 with a pawn. If White advances to d5, the closed center gives Black time to move the f6-knight and prepare …f5 against e4.
d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6 d5|Gain space and choose a wing|The d-pawn attacks the knight on c6 and locks the center. White can prepare c5 on the queenside while Black tries to open the kingside with …f5.|Ne7 Ne1|The knight can head to d3 to support c5. Moving it from f3 also clears the way for f3 to reinforce e4.
d4 Nf6 c4 c5 d5|Gain space and keep the center closed|White avoids exchanging the d-pawn for a flank pawn. The pawn on d5 denies Black the c6-square for a knight, but Black can undermine it with …e6.
d4 Nf6 c4 c5 d5 b5|Offer a pawn for open files|Black attacks c4, the pawn supporting d5. If White takes on b5, Black can offer the a-pawn as well to open lines against the queenside.|cxb5 a6 bxa6 Bxa6|Black has given up a pawn. The a- and b-files are now half-open for Black, and the bishop on a6 looks toward e2.
d4 Nf6 c4 c5 d5 e6 Nc3 exd5 cxd5 d6|Prepare queenside counterplay|The d6-pawn controls e5 and opens the c8 bishop’s diagonal. White can build a center with e4, while Black’s three queenside pawns against two give Black a reason to prepare …b5.
d4 f5|Claim e4 at the cost of king cover|The f-pawn controls e4 and gives Black room for kingside play. Moving it also weakens the diagonal toward the king on e8, so Black needs to watch checks from h5.
c4 e5|Take the center in a reversed Sicilian|Black controls d4 with the e-pawn. White’s c-pawn can challenge a later …d5, so Black must decide how to support that break.|Nc3 Nf6 g3 d5|Black opens the center before the bishop reaches g2.
c4 c5|Contest d4 from the flank|The two c-pawns control opposite central squares. White can prepare d4 with Nf3, while Black can use …Nc6 to add another attacker to d4.
Nf3 d5 c4|Invite the d-pawn forward|White attacks d5 without committing the d-pawn. If Black advances, White can attack the new pawn chain with e3 or b4.|d4 e3|White attacks the advanced pawn immediately and frees the f1 bishop.
`.trim()
const map = {}
for (const record of entries.split('\n')) {
  const [pgn, title, why, example, point] = record.split('|')
  const b = new Chess()
  let root
  try {
    for (const san of pgn.split(' ')) root = b.move(san, { strict: true })
    const key = root.before.split(' ').slice(0, 4).join(' ') + ' ' + root.lan
    if (map[key]) throw Error('Duplicate row')
    if (!!example !== !!point) throw Error('Missing example or summary')
    const moves = example?.split(' ').map((san) => b.move(san, { strict: true }))
    map[key] = { title, why, example, reply: moves?.[0].lan, point }
  } catch (e) {
    console.error(record)
    throw e
  }
}
writeFileSync(
  'src/theory-data.ts',
  '// Generated from validated SAN examples in engine/theory.mjs\nexport const notes=' +
    JSON.stringify(map, null, 2) +
    '\n',
)
console.log(Object.keys(map).length, 'legal opening notes')
