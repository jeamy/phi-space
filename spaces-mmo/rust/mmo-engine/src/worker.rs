//! What the world worker runs (`server/world-host.ts`): its recurring jobs, as its `runs` table has them (each in
//! `stableTerrain`, on the world as the rooms grew).
use phi_json::Json;

use crate::clock::{by_peoples_pace, season_tick, sync_rates};
use crate::commands::mill::storm_turns_mills;
use crate::commands::wind::storm_raises_wind;
use crate::sweep::sweep_tick;
use crate::commands::cart::cart_tick;
use crate::commands::care::care_tick;
use crate::commands::depot::ship_call_tick;
use crate::commands::village::feast_tick;
use crate::commands::epoch::epoch_tick;
use crate::commands::field::field_tick;
use crate::commands::garden::{commons_tick, garden_tick, storm_fills_barrels};
use crate::commands::passage::passage_tick;
use crate::commands::trees::tree_tick;
use crate::commands::festival::show_tick;
use crate::commands::growth::growth_tick;
use crate::commands::settlement::settlement_tick;
use crate::commands::shop::loan_tick;
use crate::commands::townhall::motion_tick;
use crate::commands::trade::{market_tick, orders_tick};
use crate::commands::goal::goal_tick;
use crate::commands::post::post_tick;
use crate::commands::welcome::welcome_tick;
use crate::commands::meadow::meadow_tick;
use crate::commands::wild::wild_tick;
use crate::commands::wind::wind_tick;
use crate::fire::{chain_tick, fire_tick, flood_tick, fog_tick, storm_tick};
use crate::room_growth::{end_terrain, spatial_world, stable_terrain};
use crate::space::{Error, Result, Space};

/// The jobs of `runs`.
pub const JOBS: &[&str] = &["fire", "fog", "flood", "sweep", "orders", "market", "storm", "wind", "garden", "wild", "epoch"];

/// Runs the recurring job `job` once. `view`: what growth decides on before it takes a lock (the world's copy, or the
/// space; `growthTick`'s `view`).
pub async fn run_job(space: &Space, w: &Json, job: &str, msg_lease_ms: f64, view: &Space, others: &[Space]) -> Result<()> {
	if !JOBS.contains(&job) { return Err(Error::Other(format!("unknown job {job}"))); }
	let txn = stable_terrain(space).await?;
	let r: Result<()> = async {
		let live = spatial_world(space, w).await?;
		match job {
			"fire" => { fire_tick(space, &live, msg_lease_ms).await?; chain_tick(space, &live, msg_lease_ms).await }
			"fog" => fog_tick(space, &live, msg_lease_ms).await,
			"flood" => { if by_peoples_pace(space).await? { flood_tick(space, &live, msg_lease_ms).await } else { Ok(()) } }
			"sweep" => { sync_rates(space).await?; sweep_tick(space, &live).await }
			"orders" => { orders_tick(space, &live).await?; feast_tick(space, &live).await?; goal_tick(space, &live, others, msg_lease_ms).await?; Ok(()) }
			"market" => { market_tick(space, &live).await?; ship_call_tick(space, &live, msg_lease_ms).await?; post_tick(space, &live, others).await?; welcome_tick(space, &live, others).await?; Ok(()) }
			"storm" => {
				if !by_peoples_pace(space).await? { return Ok(()); }
				let room = storm_tick(space, &live, msg_lease_ms).await?;
				storm_fills_barrels(space, &live, room.as_deref()).await?;
				storm_turns_mills(space, &live, room.as_deref()).await?;
				storm_raises_wind(space, &live, room.as_deref(), msg_lease_ms).await
			}
			"wind" => { if std::env::var("SPACES_MMO_WIND").as_deref() != Ok("0") { wind_tick(space, &live, msg_lease_ms).await?; } Ok(()) }
			"garden" => {
				garden_tick(space, &live).await?;
				commons_tick(space, &live).await?;
				tree_tick(space, &live).await?;
				field_tick(space, &live, msg_lease_ms).await?;
				cart_tick(space, &live, msg_lease_ms).await?;
				passage_tick(space, msg_lease_ms).await?;
				care_tick(space, &live).await?;
				Ok(())
			}
			"wild" => { wild_tick(space, &live, msg_lease_ms).await?; meadow_tick(space, &live, msg_lease_ms).await?; Ok(()) }
			"epoch" => {
				epoch_tick(space, &live, msg_lease_ms).await?;
				settlement_tick(space, &live, msg_lease_ms).await?;
				crate::commands::road::road_tick(space, &live, msg_lease_ms).await?;
				motion_tick(space, &live, msg_lease_ms).await?;
				show_tick(space, &live, msg_lease_ms).await?;
				loan_tick(space, &live, msg_lease_ms).await?;
				season_tick(space, &live, msg_lease_ms).await?;
				Ok(())
			}
			_ => unreachable!(),
		}
	}.await;
	end_terrain(space, &txn).await?;
	r?;
	// the epoch job lets the rooms grow after its ticks, on the world as defined (growth takes the world lock itself)
	if job == "epoch" { growth_tick(space, w, msg_lease_ms, view).await?; }
	Ok(())
}
