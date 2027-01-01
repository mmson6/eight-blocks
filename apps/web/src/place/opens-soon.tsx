import { listCities } from "@eightblocks/contracts";
import { P } from "@eightblocks/ui";
import { SitePage } from "../frames/site";
import { paths } from "../paths";
import { ask } from "../server/api";
import { visitor } from "../server/visitor";
import { TellMe } from "../shop/tell-me";

/**
 * The first page before the first city opens (docs/WORDS.md, part 19). Once we have said that it opens soon (Web 10.16), people
 * can ask to hear when.
 */
export async function OpensSoon() {
  const [{ market, me }, { cities }] = await Promise.all([visitor(), ask(listCities, { query: {} })]);
  const city = cities.find((c) => c.slug === market.slug);
  return (
    <SitePage
      hero={
        <img
          className="hero"
          src="/pictures/trio.jpg"
          alt="Three coffee bags and a cup in morning light"
          fetchPriority="high"
        />
      }
    >
      <section className="welcome">
        <h1>Fresh coffee from {market.city} roasters, soon.</h1>
        <div className="welcome__side">
          <P size={17} style={{ marginBottom: 22 }}>
            Every bag shows the day it was roasted, or the day it will be. We are getting ready, and nothing
            can be ordered yet.
          </P>
          {city ? (
            <TellMe
              wish={{ about: "area_opens", words: city.middle, market: city.slug }}
              button={`Tell me when ${city.name} opens`}
              email={me?.email ?? null}
              to={paths.told(city.slug)}
            />
          ) : null}
        </div>
      </section>
    </SitePage>
  );
}
