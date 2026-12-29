import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { useMe } from "@eightblocks/phone/me/me";
import { Redirect } from "expo-router";
import { paths } from "../paths";
import { useShelf } from "../shelf/use-shelf";

/** "Start brewing with Eight Blocks": the bag that is open at home. With several of them they choose, and without one there are the guides. */
export function BrewNow() {
  const me = useMe();
  const shelf = useShelf();
  if (me === null) return <Redirect href={paths.brewGuides} />;
  return (
    <Page home={paths.shelf}>
      <Loaded of={shelf} gone={<Redirect href={paths.brewGuides} />}>
        {({ bags }) => {
          const open = bags.filter((b) => b.state === "open" && b.cups > 0);
          const [first] = open;
          if (!first) return <Redirect href={paths.brewGuides} />;
          return <Redirect href={open.length > 1 ? paths.shelf : paths.brewBag(first.id)} />;
        }}
      </Loaded>
    </Page>
  );
}
