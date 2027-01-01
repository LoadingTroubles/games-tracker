# Free Games & Deals

Every free game and the best discounts on Steam, Epic, Xbox and PlayStation (India prices), on one page that updates by itself.

Made by [Loading Troubles on YouTube](https://www.youtube.com/@LoadingTroubles) and [Instagram](https://www.instagram.com/loading_troubles/).

## How it runs

GitHub Actions runs `scripts/update.mjs` every hour. Free games and news are checked every time, and store prices every 6 hours. The new prices are saved in `site/data`, and the folder `site` goes online with GitHub Pages.

Every game in the deals is also looked up in the other stores, so a tap on a deal shows its price on Steam, Xbox, PlayStation and Epic. Those prices are in `site/data/games.json`. An Epic price is asked from CheapShark at the moment a visitor opens the game.

The slide about the channel fills itself too: the wall of video covers and the newest video come from YouTube, so a new upload shows up within about an hour. A cover that is used for many streams is shown once.

If one store does not answer, its last good prices stay and the other stores still update.

## What to change

| To change | Open |
|---|---|
| Announcements, sale names, the main video | `my-page.txt` |
| Words on the page | `site/index.html` |
| Colours and layout | `site/style.css` |
| Check prices right now | Actions tab, "Update the page", Run workflow |

## Where the data comes from

The stores' own public pages, the official PlayStation, Xbox and Steam blogs, [CheapShark](https://www.cheapshark.com/) for Epic discounts, and [Frankfurter](https://frankfurter.dev/) for the dollar rate. This page is not connected with Valve, Epic Games, Microsoft or Sony. Game pictures belong to their publishers.
