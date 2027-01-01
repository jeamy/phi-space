//! Riding (`server/engine/commands/ride.ts`): `reite` puts the figure on a horse it leads along (`rides` of the character), `absteigen` down again.
use phi_json::{obj, Json};

use super::interior::is_interior;
use super::trade::consume;
use crate::context::{inventory, msg, Ctx, MsgOpts};
use crate::fire::key_text;
use crate::j;
use crate::prototypes::{resolve_prototype, spawn, At};
use crate::space::{fields, refuse, tmpl, Result, FOREVER};

const MOUNT: &str = "pferd";
async fn figure(c: &Ctx) -> Result<Json> {
	match c.space.take(&tmpl("Character", obj! { "charId" => c.char_id() }), 5_000.0, c.txn()).await? { Some(e) => Ok(fields(&e).clone()), None => refuse("Deine Figur ist gerade nicht greifbar; bitte noch einmal.") }
}

/// Runs a command of the module.
pub async fn run(c: &mut Ctx, key: &str) -> Result<()> { if key == "reite" { reite(c).await } else { absteigen(c).await } }

async fn reite(c: &mut Ctx) -> Result<()> {
	if j::truthy(j::at(&c.actor, "rides")) { return refuse("Du sitzt schon auf deinem Pferd."); }
	if is_interior(c.room()) { return refuse("Im Haus reitet man nicht; geh erst hinaus."); }
	let Some(it) = inventory(c).await?.iter().map(fields).find(|i| j::s(i, "proto") == MOUNT).cloned() else {
		return refuse("Du hast kein Pferd bei dir. Gesa am Markt von Kupferhafen verkauft Pferde; aus deinem Gehege holst du eins mit „ausstallen“.");
	};
	let mut ch = figure(c).await?;
	let me = c.char_id().to_owned();
	consume(c, &it, &me).await?;
	j::set(&mut ch, "rides", obj! { "itemId" => j::at(&it, "itemId").clone(), "proto" => j::at(&it, "proto").clone() });
	c.space.write(&tmpl("Character", ch), c.txn(), FOREVER).await?;
	msg(c, "*", "emote", &format!("{} steigt aufs Pferd.", key_text(j::at(&c.actor, "name"))), MsgOpts::default()).await
}

async fn absteigen(c: &mut Ctx) -> Result<()> {
	let ch = figure(c).await?;
	let Some(rides) = j::opt(&ch, "rides").filter(|r| j::truthy(r)).cloned() else { return refuse("Du sitzt auf keinem Pferd.") };
	let Some(p) = resolve_prototype(&c.space, j::s(&rides, "proto")).await? else { return refuse("Das geht gerade nicht; bitte noch einmal.") };
	spawn(&c.space, c.txn(), c.w(), &p, At { item_id: Some(j::s(&rides, "itemId").to_owned()), location: c.char_id().to_owned(), x: -1.0, y: -1.0, ..Default::default() }, &Json::Null).await?;
	c.space.write(&tmpl("Character", j::without(&ch, "rides")), c.txn(), FOREVER).await?;
	msg(c, "*", "emote", &format!("{} steigt vom Pferd und klopft ihm den Hals.", key_text(j::at(&c.actor, "name"))), MsgOpts::default()).await
}
