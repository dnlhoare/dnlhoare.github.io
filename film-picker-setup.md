# Private Film Night setup

`film-picker.html` is intentionally not included in the public demo catalog. The page itself contains no film list; the API requires the shared key before it returns or changes data.

## Cloudflare Pages

1. Create a D1 database for this tool and bind it to the Pages project as `FILM_DB`.
2. Apply `migrations/0002_film_picker.sql` to that database. With Wrangler installed and authenticated, run `npx wrangler d1 execute <database-name> --remote --file=migrations/0002_film_picker.sql` from the project root.
3. In the Pages project settings, add these Functions environment variables/secrets for Production (and Preview if wanted):
   - `TMDB_TOKEN`: a TMDB API Read Access Token.
   - `FILM_APP_KEY`: a long random shared key for the two of you.
4. Deploy the site and open `/film-picker.html`. Enter the shared key in each browser session.

The **Refresh picks** button is the only thing that runs discovery. Each click checks recent Rotten Tomatoes at-home releases first, then fills up to ten new titles using TMDB's UK streaming availability. It does not repeat films already in the shared list, including passed films. Year and genre filters apply to both discovery sources; animation and documentaries are excluded by default. The function makes outbound requests from Cloudflare after your browser sends the click; it does not run a crawler on your home PC.

The page uses TMDB for discovery, images and availability. Include the required TMDB attribution when using the tool: “This product uses the TMDB API but is not endorsed or certified by TMDB.”

RT markup and audience-count wording can change. If a refresh can’t read a page, it retains the last score and reports that some RT checks failed. Audience counts shown with `+` are lower-bound counts as displayed by RT, not exact totals. The shared key protects this personal list from casual access; for stronger access control, put the page behind Cloudflare Access as well.
