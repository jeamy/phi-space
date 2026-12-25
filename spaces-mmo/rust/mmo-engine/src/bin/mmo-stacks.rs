//! Stacks by hand (docs/stapel-plan-2026-12-25.en.md): `mmo-stacks gather|unstack <space address>`, from spaces-mmo/.
//! `gather` puts the like things of every chest and estate (with SPACES_MMO_STACKS_PACKS=1 of every pack too) into stacks, as the world worker's sweep does with
//! SPACES_MMO_STACKS=1; `unstack` is the way back (turn the sweep off first).
use mmo_engine::{stacks, world_host};

#[tokio::main(flavor = "current_thread")]
async fn main() {
	let args: Vec<String> = std::env::args().skip(1).collect();
	let (Some(what), Some(address)) = (args.first(), args.get(1)) else { eprintln!("usage: mmo-stacks gather|unstack <space address>"); std::process::exit(2) };
	let local = tokio::task::LocalSet::new();
	let done = local.run_until(async {
		let space = world_host::connect(address)?;
		let world = mmo_engine::world::load_world(&std::env::current_dir().expect("a directory"), "leuchtfeuer")?;
		let n = match what.as_str() {
			"gather" => stacks::compact_places(&space, &world, std::env::var("SPACES_MMO_STACKS_PACKS").is_ok_and(|v| v == "1")).await?,
			"unstack" => stacks::unstack_all(&space).await?,
			other => return Err(mmo_engine::space::Error::Other(format!("unknown: {other}"))),
		};
		let left = space.count(&mmo_engine::space::tmpl("Stack", phi_json::obj! {}), None).await?;
		println!("{what}: {n} things, {left} stacks");
		Ok::<(), mmo_engine::space::Error>(())
	}).await;
	if let Err(e) = done { eprintln!("mmo-stacks: {e}"); std::process::exit(1) }
}
