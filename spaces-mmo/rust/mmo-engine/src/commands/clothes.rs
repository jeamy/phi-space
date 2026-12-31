//! Clothes (`server/engine/commands/clothes.ts`): a dress, a shirt and trousers of linen, worn (`trage`, `ausziehen`) as part of
//! the figure (Character.worn) and dyed (`färbe`) with a field of the thing.
use phi_json::{obj, Json, Object};

use super::build::no_article;
use super::trade::{consume, move_item};
use crate::context::{inventory, items_named, msg, Ctx, MsgOpts};
use crate::fire::key_text;
use crate::j;
use crate::js;
use crate::prototypes::{resolve_prototype, spawn, At};
use crate::space::{fields, not_understood, refuse, tmpl, Error, Result, FOREVER};

const SLOTS: [&str; 2] = ["top", "legs"];
fn txt(v: &Json) -> String { key_text(v) }
fn garment<'a>(d: &'a Json, proto: &str) -> Option<&'a Json> { j::by(j::a(d, "garments"), "proto", proto) }
fn proto_name(w: &Json, key: &str) -> String { j::by(j::a(w, "prototypes"), "key", key).map_or_else(|| key.to_owned(), |p| txt(j::at(p, "name"))) }
fn short(s: &str) -> String { js::slice16(s, 0, Some(30)).to_owned() }

/// `dyedOwn`: what a garment of a colour is called and looks like.
pub fn dyed_own(w: &Json, proto: &str, dye: &str) -> Object {
	let d = j::at(w, "clothes");
	let mut o = Object::new();
	let (Some(g), Some(k), Some(p)) = (garment(d, proto), j::by(j::a(d, "colours"), "key", dye), j::by(j::a(w, "prototypes"), "key", proto)) else { return o };
	let mut glyph = j::object(j::at(p, "glyph"));
	glyph.insert("color", j::at(k, "color").clone());
	o.insert("name", Json::from(format!("{}{} {}", j::s(k, "adjective"), j::s(g, "ending"), j::s(p, "name"))));
	o.insert("aliases", j::opt(p, "aliases").cloned().unwrap_or(Json::Array(vec![])));
	o.insert("glyph", Json::Object(glyph));
	o.insert("icon", Json::from(format!("items/{proto}-{dye}.png")));
	o.insert("dye", Json::from(dye));
	o
}
fn worn_name(w: &Json, x: &Json) -> String {
	let proto = j::s(x, "proto");
	j::so(x, "dye").and_then(|k| dyed_own(w, proto, k).get("name").map(txt)).unwrap_or_else(|| proto_name(w, proto))
}
/// `wornView`: what a figure wears, as the page shows and draws it.
pub fn worn_view(w: &Json, worn: &Json) -> Option<Json> {
	let d = j::opt(w, "clothes")?;
	let mut out = Object::new();
	for slot in SLOTS {
		let Some(x) = j::opt(worn, slot) else { continue };
		let Some(g) = garment(d, j::s(x, "proto")) else { continue };
		let color = j::so(x, "dye").and_then(|k| j::by(j::a(d, "colours"), "key", k)).map_or_else(|| j::at(d, "plain").clone(), |k| j::at(k, "color").clone());
		let mut o = obj! { "name" => worn_name(w, x), "color" => color };
		if j::b(g, "dress") { j::set(&mut o, "dress", true); }
		out.insert(slot, o);
	}
	if out.is_empty() { None } else { Some(Json::Object(out)) }
}

async fn figure(c: &Ctx) -> Result<Json> {
	match c.space.take(&tmpl("Character", obj! { "charId" => c.char_id() }), 5_000.0, c.txn()).await? { Some(e) => Ok(fields(&e).clone()), None => refuse("Deine Figur ist gerade nicht greifbar; bitte noch einmal.") }
}
async fn dress(c: &Ctx, ch: &Json, worn: Object) -> Result<()> {
	let mut f = j::object(&j::without(ch, "worn"));
	if !worn.is_empty() { f.insert("worn", Json::Object(worn)); }
	c.space.write(&tmpl("Character", Json::Object(f)), c.txn(), FOREVER).await?;
	Ok(())
}
/// `intoPack`: a garment taken off is a thing in the pack again, the same one.
async fn into_pack(c: &Ctx, x: &Json) -> Result<()> {
	let proto = j::s(x, "proto");
	let Some(p) = resolve_prototype(&c.space, proto).await? else { return refuse("Das lässt sich gerade nicht ausziehen; bitte noch einmal.") };
	let own = j::so(x, "dye").map_or(Json::Null, |k| Json::Object(dyed_own(c.w(), proto, k)));
	spawn(&c.space, c.txn(), c.w(), &p, At { item_id: Some(j::s(x, "itemId").to_owned()), location: c.char_id().to_owned(), x: -1.0, y: -1.0, ..Default::default() }, &own).await?;
	Ok(())
}
fn wearing(w: &Json, worn: &Json) -> String { SLOTS.iter().filter_map(|s| j::opt(worn, s)).map(|x| worn_name(w, x)).collect::<Vec<_>>().join(" und ") }

/// Runs a command of the module.
pub async fn run(c: &mut Ctx, key: &str, arg: &str) -> Result<()> {
	let Some(d) = j::opt(c.w(), "clothes").cloned() else { return refuse("In dieser Welt gibt es keine Kleidung zum Anziehen.") };
	match key { "trage" => trage(c, &d, arg).await, "ausziehen" => undress(c, arg).await, "färbe" => faerbe(c, &d, arg).await, k => Err(Error::Other(format!("unported: clothes/{k}"))) }
}

async fn undress(c: &mut Ctx, said: &str) -> Result<()> {
	let n = no_article(&js::lower(js::trim(said)));
	let all = n.is_empty() || js::re(r"^(?:alles|all|everything)$", "").test(&n);
	let ch = figure(c).await?;
	let mut worn = j::object(j::at(&ch, "worn"));
	let w = c.world.clone();
	let off: Vec<(&str, Json)> = SLOTS.iter().filter_map(|s| worn.get(s).map(|x| (*s, x.clone()))).filter(|(_, x)| {
		let proto = j::s(x, "proto");
		let p = j::by(j::a(&w, "prototypes"), "key", proto);
		let mut names = vec![proto.to_owned(), worn_name(&w, x), p.map_or_else(String::new, |p| txt(j::at(p, "name")))];
		if let Some(p) = p { names.extend(j::a(p, "aliases").iter().map(txt)); }
		all || names.iter().any(|a| js::lower(a) == n)
	}).collect();
	if off.is_empty() { return refuse(if all { "Du trägst keine Kleidung, die du ausziehen kannst." } else { "Das hast du nicht an. „trage“ zeigt, was du trägst." }); }
	let names = off.iter().map(|(_, x)| worn_name(&w, x)).collect::<Vec<_>>().join(" und ");
	for (s, x) in &off { into_pack(c, x).await?; worn.remove(s); }
	dress(c, &ch, worn).await?;
	let me = c.char_id().to_owned();
	msg(c, &me, "info", &format!("Ausgezogen: {names}. Es liegt wieder in deinem Gepäck."), MsgOpts::default()).await
}

async fn trage(c: &mut Ctx, d: &Json, arg: &str) -> Result<()> {
	let line = js::trim(arg).to_owned();
	let m = js::caps(&js::re(r"^(?:(.*?)\s+)?(an|aus|off|on)$", "i"), &line);
	let said = no_article(js::trim(m.as_ref().map_or(line.as_str(), |m| m[1].as_deref().unwrap_or(""))));
	if m.as_ref().is_some_and(|m| js::re(r"^(?:aus|off)$", "i").test(m[2].as_deref().unwrap_or(""))) { return undress(c, &said).await; }
	let w = c.world.clone();
	let me = c.char_id().to_owned();
	if said.is_empty() {
		let text = match j::opt(&c.actor, "worn").filter(|x| j::truthy(x)) {
			Some(worn) => format!("Du trägst: {}.", wearing(&w, worn)),
			None => format!("Du trägst noch keine eigene Kleidung. Am Webstuhl entstehen aus Leinen: {}.", j::a(d, "garments").iter().map(|g| proto_name(&w, j::s(g, "proto"))).collect::<Vec<_>>().join(", ")),
		};
		return msg(c, &me, "info", &text, MsgOpts::default()).await;
	}
	let mine: Vec<Json> = inventory(c).await?.into_iter().filter(|i| garment(d, j::s(fields(i), "proto")).is_some()).collect();
	let Some(hit) = items_named(&w, &mine, &said, None).into_iter().next() else { return not_understood(format!("Du hast keine Kleidung im Gepäck, die „{}“ heißt.", short(&said))) };
	let f = fields(&hit).clone();
	let slot = garment(d, j::s(&f, "proto")).map_or("top", |g| j::s(g, "slot")).to_owned();
	let ch = figure(c).await?;
	let mut worn = j::object(j::at(&ch, "worn"));
	let before = worn.get(&slot).cloned();
	consume(c, &f, &me).await?;
	if let Some(b) = &before { into_pack(c, b).await?; }
	let mut x = obj! { "itemId" => j::at(&f, "itemId").clone(), "proto" => j::at(&f, "proto").clone() };
	if let Some(k) = j::opt(&f, "dye") { j::set(&mut x, "dye", k.clone()); }
	worn.insert(slot, x);
	dress(c, &ch, worn).await?;
	msg(c, "*", "emote", &format!("{} zieht sich um: {}.", txt(j::at(&c.actor, "name")), txt(j::at(&f, "name"))), MsgOpts::default()).await?;
	if let Some(b) = &before { msg(c, &me, "info", &format!("Wieder im Gepäck: {}.", worn_name(&w, b)), MsgOpts::default()).await?; }
	Ok(())
}

async fn faerbe(c: &mut Ctx, d: &Json, arg: &str) -> Result<()> {
	let w = c.world.clone();
	let me = c.char_id().to_owned();
	let colours = j::a(d, "colours");
	let m = js::caps(&js::re(r"^(.+?)\s+(?:in\s+|mit\s+)?(\S+)$", "i"), js::trim(arg));
	let word = m.as_ref().map_or_else(String::new, |m| js::lower(m[2].as_deref().unwrap_or("")));
	let k = colours.iter().find(|x| j::s(x, "key") == word || j::strs(j::a(x, "words")).contains(&word.as_str()));
	let (Some(m), Some(k)) = (m, k) else { return not_understood(format!("Was färbst du, und wie? Zum Beispiel: färbe leinenkleid blau. Es gibt: {}.", colours.iter().map(|x| txt(j::at(x, "name"))).collect::<Vec<_>>().join(", "))) };
	let key = j::s(k, "key");
	let inv = inventory(c).await?;
	let said = js::trim(&no_article(m[1].as_deref().unwrap_or(""))).to_owned();
	let mine: Vec<Json> = inv.iter().filter(|i| garment(d, j::s(fields(i), "proto")).is_some()).cloned().collect();
	let hits = items_named(&w, &mine, &said, None);
	let Some(hit) = hits.iter().find(|i| j::so(fields(i), "dye") != Some(key)).or_else(|| hits.first()) else { return not_understood(format!("Du hast keine Kleidung im Gepäck, die „{}“ heißt. Was du trägst, ziehst du vorher aus.", short(&said))) };
	let f = fields(hit).clone();
	if j::so(&f, "dye") == Some(key) { return refuse(format!("{} hat diese Farbe schon.", txt(j::at(&f, "name")))); }
	let needs = j::strs(j::a(k, "needs"));
	let pots: Vec<Option<&Json>> = needs.iter().map(|p| inv.iter().find(|i| j::s(fields(i), "proto") == *p)).collect();
	if pots.iter().any(Option::is_none) {
		return refuse(format!("Für {} brauchst du {}. Farbe kochst du am Herd einer Hütte aus Färberpflanzen.", txt(j::at(k, "name")), needs.iter().map(|p| format!("1 {}", proto_name(&w, p))).collect::<Vec<_>>().join(" und ")));
	}
	for x in pots.into_iter().flatten() { consume(c, fields(x), &me).await?; }
	let own = dyed_own(&w, j::s(&f, "proto"), key);
	let name = own.get("name").map_or_else(String::new, txt);
	let extra: Vec<(&str, Json)> = ["name", "aliases", "glyph", "icon", "dye"].iter().filter_map(|k| own.get(k).map(|v| (*k, v.clone()))).collect();
	move_item(c, &f, &me, &me, &extra).await?;
	msg(c, "*", "emote", &format!("{} färbt Kleidung: {name}.", txt(j::at(&c.actor, "name"))), MsgOpts::default()).await
}
