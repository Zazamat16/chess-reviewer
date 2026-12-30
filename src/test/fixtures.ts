import type { ApiGame } from '../lib/chesscomApi'

// Real chess.com replies with the player names, ratings and ids replaced.
export const ME = 'TestPlayer'
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

export const RUY_UUID = '11111111-0456-11f2-85d9-c8405601000f'
export const RUY_PGN = `[Event "Live Chess"]
[Site "Chess.com"]
[Date "2026.12.30"]
[Round "-"]
[White "TestPlayer"]
[Black "Rival_One"]
[Result "1-0"]
[Timezone "UTC"]
[ECO "C60"]
[ECOUrl "https://www.chess.com/openings/Ruy-Lopez-Opening"]
[UTCDate "2026.12.30"]
[UTCTime "13:40:11"]
[WhiteElo "795"]
[BlackElo "786"]
[TimeControl "180"]
[Termination "TestPlayer won - game abandoned"]
[Link "https://www.chess.com/game/live/${RUY_UUID}"]

1. e4 {[%clk 0:02:59.6]} 1... e5 {[%clk 0:02:51.9]} 2. Nf3 {[%clk 0:02:58.3]} 2... Nc6 {[%clk 0:02:26.7]} 3. Bb5 {[%clk 0:02:54.6]} 3... Bd6 {[%clk 0:02:23.7]} 4. O-O {[%clk 0:02:51.7]} 4... Nf6 {[%clk 0:02:22.3]} 5. Re1 {[%clk 0:02:50.8]} 5... O-O {[%clk 0:02:20.8]} 6. c3 {[%clk 0:02:49.8]} 6... a6 {[%clk 0:02:16]} 7. Ba4 {[%clk 0:02:47.9]} 7... b5 {[%clk 0:02:14.5]} 8. Bc2 {[%clk 0:02:47.3]} 8... Bb7 {[%clk 0:02:11.7]} 9. d4 {[%clk 0:02:46.4]} 9... exd4 {[%clk 0:02:10.2]} 10. cxd4 {[%clk 0:02:46.3]} 10... Ng4 {[%clk 0:02:06.3]} 11. e5 {[%clk 0:02:19.6]} 11... Bb4 {[%clk 0:01:59.7]} 12. Re4 {[%clk 0:02:11.8]} 12... h5 {[%clk 0:01:51.2]} 13. d5 {[%clk 0:02:01.6]} 13... Ne7 {[%clk 0:01:32.8]} 14. Rxb4 {[%clk 0:01:59]} 1-0
`

const MATE_PGN = `[Event "Live Chess"]
[White "Rival_Two"]
[Black "TestPlayer"]
[Result "0-1"]
[ECO "A00"]
[ECOUrl "https://www.chess.com/openings/Barnes-Opening-Fools-Mate-2.g4-Qh4"]

1. f3 {[%clk 0:04:58]} 1... e5 {[%clk 0:04:59]} 2. g4 {[%clk 0:04:55]} 2... Qh4# {[%clk 0:04:57.5]} 0-1
`

export function apiGame(over: Partial<ApiGame> & { url: string }): ApiGame {
  return {
    uuid: '',
    pgn: MATE_PGN,
    time_control: '300',
    time_class: 'blitz',
    end_time: 1_798_000_000,
    rules: 'chess',
    initial_setup: START,
    white: { username: 'Rival_Two', rating: 801, result: 'checkmated' },
    black: { username: ME, rating: 790, result: 'win' },
    ...over,
  }
}

export const RUY = apiGame({
  url: 'https://www.chess.com/game/live/190000000174',
  uuid: RUY_UUID,
  pgn: RUY_PGN,
  time_control: '180',
  end_time: 1_798_638_193,
  white: { username: ME, rating: 795, result: 'win' },
  black: { username: 'Rival_One', rating: 786, result: 'abandoned' },
})
export const MATE = apiGame({ url: 'https://www.chess.com/game/live/190000000100', uuid: '22222222-0456-11f2-85d9-c8405601000f' })
export const CHESS960 = apiGame({
  url: 'https://www.chess.com/game/live/190000000960',
  uuid: '33333333-0456-11f2-85d9-c8405601000f',
  rules: 'chess960',
})
export const OLD_DRAW = apiGame({
  url: 'https://www.chess.com/game/daily/500001',
  uuid: '44444444-0456-11f2-85d9-c8405601000f',
  time_control: '1/86400',
  time_class: 'daily',
  end_time: 1_704_100_000,
  white: { username: ME, rating: 700, result: 'timevsinsufficient' },
  black: { username: 'Rival_Three', rating: 710, result: 'timevsinsufficient' },
})
