# Pips Solver

Pips is a daily puzzle from the New York Times: cover a board of colored regions with dominoes, so that each region keeps its rule. This finds where every domino goes, all at once or one at a time with the reason.

1. Go here: https://bracketdash.github.io/pips/
2. Tap or drag across the squares of a region, then pick its rule: all the same (=), all different (≠), a sum, less than (<) or more than (>). *Any* is a region with no sign.
3. Tap an empty square somewhere else to start the next region. *New region* starts one right beside the last. Tap a region to go back to it, and tap a square of the region you're on to take it out. If the board doesn't fit, change *Squares across*.
4. Switch to *Dominoes* and tap the ones you were given. They line up under the board, where a tap takes one back. On a phone all of this folds away once you solve it or load a random puzzle; tap *Board*, *Dominoes* or a square to bring it back.
5. Tap Solve. If no answer fits, the bar turns red. If there's more than one, it shows one and says so.
6. Or tap *Show one domino* for just the next one, with the reason it goes there.
7. Or try a random puzzle: easy, medium or hard. Each has exactly one answer.
8. **Auto** keeps showing dominoes until the puzzle is solved. Turn on *Auto goes on to another puzzle* to keep it going, and use the arrow at the top right to speed it up.

Undo goes back a step, whatever it was, and the puzzle is saved in your browser.

## How it works

The solver looks for the open square with the fewest ways to cover it, counting only the numbers its region could still take, and tries each one. After every domino it checks that each region can still keep its rule with the halves that are left: a region that adds up to 12 is out of reach once the biggest halves left can't make it, and one that's all the same needs enough of that number. Real puzzles take a few milliseconds.

*Show one domino* looks for something you could see for yourself: a square only one domino fits, or a domino with only one place left. If there's nothing like that, it looks one step further, leaving out anything that would strand another square. When even that settles nothing, it takes one from the answer and says it's harder to see. In the random puzzles that's about one step in 25.

The random puzzles (40 of each kind, in `puzzles.js`) come from `tools/make-puzzles.js`. It lays dominoes at random, splits the board into regions with rules that fit, and tightens the rules until there's only one answer.

## Built with

[Playset](https://bracketdash.github.io/playset/) draws the page: its stylesheet, the Auto button, the status bar, the help window and the light / dark / system switch. Its utils plugin saves the puzzle with its Undo steps and handles the arrow keys. All of it loads from jsDelivr, and the switch for how fast Auto goes comes from [Hatchlings](https://github.com/bracketdash/hatchlings). The folder is just the page, `app.js` (the page's code), `solver.js` (the rules and the solver), `puzzles.js` and `styles.css`. Open `index.html` straight from disk, or see it live.

Tests: `npm test` (there's nothing to install). `tests/solver.test.js` checks the solver against a plain search on 5,000 small puzzles, that a step with a reason is right in every answer, and that each random puzzle has exactly one. `tests/page.test.js` checks that `index.html` asks for the newest copy of each file. Run `npm run stamp` after changing one.
