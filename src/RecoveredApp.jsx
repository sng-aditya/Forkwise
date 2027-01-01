import * as v from "react";
import * as J from "react/jsx-runtime";
import { Chess as z } from "chess.js";
import { Bell, Menu, Microscope, Radio, User, EyeOff as Cn, Lightbulb as Cr, ChevronFirst as K, Eye as Tn, ChevronRight as an, RotateCw as bi, FolderOpen as cr, ChevronLast as en, Volume2 as eo, FileBarChart as er, Play as fi, Handshake as hr, Flag as ir, ChevronLeft as nn, VolumeX as no, Cpu as pn, GitBranch as q, Settings as ta, BookOpen as vt, Undo2 as ya, Dumbbell as yn, Upload as xa, LineChart as xt, Home as _r } from "lucide-react";
import { ExtraNavigation } from "./components/ExtraNavigation";
import { ConfirmDialog } from "./components/ConfirmDialog";
import { Toast } from "./components/Toast";
import { AuthModal as pu } from "./components/AuthModal";
import { BotAvatar as hu, CHESS_BOTS as mu } from "./components/BotAvatars";
import { ChessBoard as pl, BOARD_THEMES as sl } from "./components/ChessBoard";
import { EvalBar as Su } from "./components/EvalBar";
import { GameEndDialog as rd } from "./components/GameEndDialog";
import { GameReportScreen as dd } from "./components/GameReportScreen";
import { CLASS_META as od, GameReviewPanel as ld } from "./components/GameReviewPanel";
import { LandingScreen as hd } from "./components/LandingScreen";
import { StockfishEngine as rf } from "./engine/stockfishEngine";
import { getActiveUser as au, getGuestAccount as tu, getUserGames as du, setActiveUser as ou, updateUserPreferences as cu, upsertSavedGame as fu, deleteSavedGame } from "./services/storage";
import { buildShareablePositionUrl as nl, getSharedPositionById, readPositionIdFromUrl as rl } from "./services/positionStore";
import { runFullGameAnalysis as _f } from "./utils/analysis";
import { ChessPiece as ol, PIECE_THEMES as al } from "./utils/chessPieces";
import { detectOpening as wu } from "./utils/openings";
import { buildAnnotatedPgn, parseSinglePgn as Eu } from "./utils/pgnTools";
import { soundEngine as xd } from "./utils/sound";
import { computeCapturedAndMaterial as Sf } from "./utils/material";
import { TIME_CONTROL_GROUPS as vf, ALL_TIME_CONTROLS as yf } from "./utils/gameSetup";
import { playerInitials } from "./utils/playerName";
import { PlaySetupScreen } from "./components/PlaySetupScreen";
const OnlineGameScreen = v.lazy(() => import("./components/OnlineGameScreen").then((m) => ({ default: m.OnlineGameScreen })));
import { AboutUsPage, PrivacyPolicyPage } from "./components/InfoPages";
import { gameIdFromUrl } from "./services/onlineGames";
import { evaluateTimeoutResult } from "./utils/chessRules";
import { monotonicNow, createChessClock, settleChessClock, completeChessClockMove, pauseChessClock, resumeChessClock } from "./utils/chessClock.mjs";
import { DESKTOP_PRIMARY_NAV, FOOTER_SECONDARY_NAV, MOBILE_BOTTOM_NAV, isBoardScreen, isBroadcastPath, isPositionPath, isRouteActive, normalizePath, pathForScreen, resolveScreenFromUrl, shouldConfirmAbandon } from "./utils/routes";

const Y = v.lazy(() => import("./components/AnalyseGameScreen").then(m => ({ default: m.AnalyseGameScreen })));
const Ed = v.lazy(() => import("./components/TrainingScreen").then(m => ({ default: m.TrainingScreen })));
const BroadcastsScreen = v.lazy(() => import("./components/BroadcastsScreen").then(m => ({ default: m.BroadcastsScreen })));
const vd = v.lazy(() => import("./components/OpeningExplorerScreen").then(m => ({ default: m.OpeningExplorerScreen })));
const yd = v.lazy(() => import("./components/PerformanceScreen").then(m => ({ default: m.PerformanceScreen })));
const tf = v.lazy(() => import("./components/WeaknessesScreen").then(m => ({ default: m.WeaknessesScreen })));
const xu = v.lazy(() => import("./components/DashboardScreen").then(m => ({ default: m.DashboardScreen })));
const nd = v.lazy(() => import("./components/GameLibraryScreen").then(m => ({ default: m.GameLibraryScreen })));
const bd = v.lazy(() => import("./components/SettingsScreen").then(m => ({ default: m.SettingsScreen })));

const ROUTE_FALLBACK = J.jsx("div", {
	role: "status",
	className: "fw-loading flex-1 flex items-center justify-center p-10 text-sm text-slate-400",
	children: "Loading…"
});

function initialScreenFromUrl(hasOnlineId) {
	return resolveScreenFromUrl(window.location.href, hasOnlineId);
}
export function App() {
	let [onlineId, setOnlineId] = v.useState(() => gameIdFromUrl(window.location.href));
	let [missingPositionId, setMissingPositionId] = v.useState(null);
	let [endDialogReady, setEndDialogReady] = v.useState(!1);
	let [mobileDrawer, setMobileDrawer] = v.useState(null);
	let [settingsOpen, setSettingsOpen] = v.useState(!1);
	let [pendingNav, setPendingNav] = v.useState(null);
	let [confirmAction, setConfirmAction] = v.useState(null);
	let [toast, setToast] = v.useState(null);
	const showToast = v.useCallback((message, tone = "success") => {
		setToast({ id: Date.now(), message, tone });
	}, []);
	let [systemPrefersLight, setSystemPrefersLight] = v.useState(() => {
		if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
		return window.matchMedia("(prefers-color-scheme: light)").matches;
	});
	v.useEffect(() => {
		if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
		const mq = window.matchMedia("(prefers-color-scheme: light)");
		const onChange = (ev) => setSystemPrefersLight(ev.matches);
		setSystemPrefersLight(mq.matches);
		if (mq.addEventListener) mq.addEventListener("change", onChange);
		else mq.addListener(onChange);
		return () => {
			if (mq.removeEventListener) mq.removeEventListener("change", onChange);
			else mq.removeListener(onChange);
		};
	}, []);
	let [hintsUsed, setHintsUsed] = v.useState(0);
	let [notifOpen, setNotifOpen] = v.useState(!1);
	const notifRef = v.useRef(null);
	const notifBtnRef = v.useRef(null);
	const tickerRef = v.useRef(null);
	const boardToolsRef = v.useRef(null);
	const holdDelayRef = v.useRef(null);
	const holdIntRef = v.useRef(null);
	const stopHold = () => {
		if (holdDelayRef.current) { clearTimeout(holdDelayRef.current); holdDelayRef.current = null; }
		if (holdIntRef.current) { clearInterval(holdIntRef.current); holdIntRef.current = null; }
	};
	const startHold = (stepFn) => {
		stopHold();
		stepFn();
		holdDelayRef.current = setTimeout(() => {
			holdIntRef.current = setInterval(stepFn, 110);
		}, 280);
	};
	v.useEffect(() => stopHold, []);
	let [e, t] = v.useState(() => au()), [n, r] = v.useState(() => du(au().id)), [i, a] = v.useState(!1), [o, s] = v.useState(() => initialScreenFromUrl(Boolean(onlineId))), [c, l] = v.useState(`analysis`), [u, d] = v.useState(!1), [f, p] = v.useState(e.preferences.defaultOrientation), [m, h] = v.useState(!1), [g, _] = v.useState(mu[1]), y = g.elo, [b, x] = v.useState(`w`), [S, C] = v.useState(`w`), [w, ee] = v.useState(!1), [T, E] = v.useState(null), [D, te] = v.useState(null), [O, ne] = v.useState(yf[7]), [re, ie] = v.useState(yf[7].initialSeconds), [ae, k] = v.useState(yf[7].initialSeconds), [A, j] = v.useState(() => `game-${Date.now()}`), [oe, se] = v.useState({
		white: `White`,
		black: `Black`,
		event: `Casual Analysis`,
		date: new Date().toISOString().slice(0, 10),
		result: `*`
	}), [ce, M] = v.useState(new z().fen()), [N, le] = v.useState([]), [ue, de] = v.useState(0), [fe, pe] = v.useState([]), [P, F] = v.useState(null), [I, L] = v.useState(null), [me, he] = v.useState(!0), [ge, _e] = v.useState(!1), [ve, R] = v.useState([]), [ye, be] = v.useState({
		cp: 0,
		mate: null
	}), [xe, Se] = v.useState(!1), [Ce, we] = v.useState(null), [bestLineArrow, setBestLineArrow] = v.useState(null), [Te, Ee] = v.useState(null), [et, tt] = v.useState(null), [nt, rt] = v.useState(null), [it, at] = v.useState(!1), [ot, st] = v.useState(null), [ct, lt] = v.useState(!1), [ut, dt] = v.useState({
		done: 0,
		total: 0
	}), [analysisError, setAnalysisError] = v.useState(null), [analysisStalled, setAnalysisStalled] = v.useState(!1), B = v.useRef(null), ft = v.useRef(null), reviewEngineRef = v.useRef(null), pt = v.useRef(!1), analysisRunIdRef = v.useRef(0), mt = v.useRef(!1), ht = v.useRef({
		gameId: A,
		ply: 0
	}), V = e.preferences;
	const clockRef = v.useRef(createChessClock(yf[7].initialSeconds));
	const publishClock = () => {
		ie(Math.ceil(clockRef.current.w));
		k(Math.ceil(clockRef.current.b));
	};
	v.useEffect(() => (B.current = new rf(), ft.current = new rf(), reviewEngineRef.current = new rf(), () => {
		B.current?.destroy(), ft.current?.destroy(), reviewEngineRef.current?.destroy();
	}), []);
	const cancelAnalysis = v.useCallback(() => {
		pt.current = !0;
		analysisRunIdRef.current += 1;
		reviewEngineRef.current?.stop();
		ft.current?.stop();
		lt(!1);
		setAnalysisError(null);
		setAnalysisStalled(!1);
		dt({ done: 0, total: 0 });
		showToast("Analysis cancelled.");
	}, [showToast]);
	v.useEffect(() => {
		if (!ct && !analysisError) return;
		const onKeyDown = (ev) => {
			if (ev.key === "Escape") {
				ev.preventDefault();
				cancelAnalysis();
			}
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [ct, analysisError, cancelAnalysis]);
	v.useEffect(() => {
		if (!ct || ut.done > 0) {
			setAnalysisStalled(!1);
			return;
		}
		const timer = setTimeout(() => setAnalysisStalled(!0), 6000);
		return () => clearTimeout(timer);
	}, [ct, ut.done]);
	v.useEffect(() => {
		const SCREEN_LABELS = {
			"play-setup": "Play",
			landing: "Home",
			dashboard: "Dashboard",
			play: "Live Game",
			online: "Friend Game",
			analyse: "Analyse",
			"image-analysis": "Image Analysis",
			analysis: "Workspace",
			review: "Game Review",
			report: "Game Report",
			library: "Games",
			openings: "Openings",
			broadcasts: "Broadcasts",
			performance: "Performance",
			weaknesses: "Weaknesses",
			training: "Training",
			puzzles: "Puzzles",
			settings: "Settings",
			about: "About",
			privacy: "Privacy",
			"not-found": "Not Found"
		};
		const label = SCREEN_LABELS[o] || "Play";
		document.title = `${label} — Forkwise`;
	}, [o]);
	v.useEffect(() => {
		if (o === "online" || o === "not-found") return;
		const url = new URL(window.location.href);
		let changed = false;
		if (url.searchParams.has("game")) {
			url.searchParams.delete("game");
			changed = true;
		}
		if (o !== "analysis" && url.searchParams.has("position")) {
			url.searchParams.delete("position");
			changed = true;
		}
		const desiredPath = pathForScreen(o);
		const currentPath = normalizePath(url.pathname);
		const keepPositionPath = o === "analysis" && isPositionPath(currentPath);
		const keepBroadcastPath = o === "broadcasts" && isBroadcastPath(currentPath);
		if ((currentPath !== desiredPath && !keepPositionPath && !keepBroadcastPath) || changed) {
			window.history.pushState({ screen: o }, "", desiredPath + url.search + url.hash);
		}
	}, [o]);
	v.useEffect(() => {
		const onPop = () => {
			const gid = gameIdFromUrl(window.location.href);
			if (gid) {
				setMissingPositionId(null);
				setOnlineId(gid);
				s("online");
				return;
			}
			setOnlineId(null);
			const posId = rl();
			if (posId) {
				const found = getSharedPositionById(posId);
				if (found) {
					setMissingPositionId(null);
					gt(found);
				} else {
					rt(null);
					setMissingPositionId(posId);
					l("analysis");
					s("analysis");
				}
				return;
			}
			setMissingPositionId(null);
			setSettingsOpen(!1);
			const next = resolveScreenFromUrl(window.location.href, false);
			if (next) s(next);
		};
		window.addEventListener("popstate", onPop);
		return () => window.removeEventListener("popstate", onPop);
	}, []);
	v.useEffect(() => {
		const onClickOutside = (ev) => {
			const el = boardToolsRef.current;
			if (el && el.open && !el.contains(ev.target)) {
				el.open = false;
			}
			const nf = notifRef.current;
			if (nf && !nf.contains(ev.target)) {
				setNotifOpen(!1);
			}
		};
		const onEscape = (ev) => {
			if (ev.key !== "Escape") return;
			const el = boardToolsRef.current;
			if (el && el.open) {
				el.open = false;
				el.querySelector("summary")?.focus();
				return;
			}
			if (notifOpen) {
				setNotifOpen(!1);
				notifBtnRef.current?.focus();
				return;
			}
			if (mobileDrawer) {
				setMobileDrawer(null);
				return;
			}
			if (settingsOpen) {
				setSettingsOpen(!1);
			}
		};
		document.addEventListener("pointerdown", onClickOutside, true);
		document.addEventListener("keydown", onEscape);
		return () => {
			document.removeEventListener("pointerdown", onClickOutside, true);
			document.removeEventListener("keydown", onEscape);
		};
	}, [notifOpen, mobileDrawer]);
	const openOnline = (id) => {
		const url = new URL(window.location.href);
		url.pathname = pathForScreen("online");
		url.searchParams.set("game", id);
		window.history.pushState({ screen: "online", gameId: id }, "", url);
		setMissingPositionId(null);
		setOnlineId(id);
		s("online");
	};
	let gt = v.useCallback((e) => {
		setMissingPositionId(null), rt(e), j(e.position_id), se({
			white: `White`,
			black: `Black`,
			event: `Shared Position (${e.position_id})`,
			date: e.created_at.slice(0, 10),
			result: `*`
		}), M(e.fen), p(e.orientation === `black` ? `b` : `w`), le([]), de(0), pe([]), we(null), F(null), L(null), Ee(null), l(`analysis`), s(`analysis`);
	}, []);
	v.useEffect(() => {
		let e = (e) => {
			if (o === `image-analysis`) return;
			let t = e.clipboardData?.items;
			if (t) {
				for (let e of t) if (e.type.startsWith(`image/`)) {
					let t = e.getAsFile();
					if (!t) continue;
					let n = new FileReader();
					n.onload = () => {
						typeof n.result == `string` && (st(n.result), s(`image-analysis`));
					}, n.readAsDataURL(t);
					break;
				}
			}
		};
		return window.addEventListener(`paste`, e), () => window.removeEventListener(`paste`, e);
	}, [o]), v.useEffect(() => {
		let posId = rl();
		if (!posId) return;
		let found = getSharedPositionById(posId);
		if (found) {
			setMissingPositionId(null);
			gt(found);
		} else {
			rt(null);
			setMissingPositionId(posId);
			l("analysis");
			s("analysis");
		}
	}, [gt]), v.useEffect(() => {
		xd.enabled = V.soundEnabled;
		xd.pack = V.soundPack || "classic";
	}, [V.soundEnabled, V.soundPack]);
	v.useEffect(() => {
		if (!settingsOpen) return;
		const onEsc = (ev) => {
			if (ev.key === "Escape") setSettingsOpen(!1);
		};
		window.addEventListener("keydown", onEsc);
		return () => window.removeEventListener("keydown", onEsc);
	}, [settingsOpen]);
	const safeNav = (nextScreen) => {
		if (nextScreen === "settings" && o !== "settings") {
			setSettingsOpen(!0);
			return;
		}
		if (shouldConfirmAbandon(o, nextScreen, !!I, N.length)) {
			setPendingNav(nextScreen);
			return;
		}
		if (nextScreen !== "analysis") setMissingPositionId(null);
		if (nextScreen === "online") setOnlineId(gameIdFromUrl(window.location.href));
		if (nextScreen === "analysis") l("analysis");
		if (nextScreen === "broadcasts") {
			const cleanPath = pathForScreen("broadcasts");
			if (window.location.pathname !== cleanPath || window.location.search || window.location.hash) {
				window.history.pushState({ screen: "broadcasts" }, "", cleanPath);
			}
		}
		s(nextScreen);
	};
	let _t = v.useCallback((n) => {
		let r = cu(e.id, n);
		t(r);
	}, [e.id]), H = v.useCallback((e) => {
		r(du(e));
	}, []), yt = (e) => {
		t(e), p(e.preferences.defaultOrientation), H(e.id), a(!1);
	}, U = P ? P.moves : N, bt = P ? P.viewPly : ue, W = v.useMemo(() => N.length === 0 ? ce : N[N.length - 1].fenAfter, [ce, N]), G = v.useMemo(() => {
		if (bt === 0) return ce;
		let e = U[bt - 1];
		return e ? e.fenAfter : W;
	}, [
		ce,
		U,
		bt,
		W
	]), St = bt === U.length, Ct = v.useMemo(() => new z(W), [W]), wt = v.useMemo(() => new z(G), [G]), Tt = v.useMemo(() => wu(U.slice(0, bt).map((e) => e.san)), [U, bt]), Et = isBoardScreen(o);
	v.useEffect(() => {
		if (O.initialSeconds === 0 || I || o !== `play` || c === `analysis` || N.length === 0) return;
		clockRef.current = resumeChessClock(clockRef.current, Ct.turn(), monotonicNow());
		const tick = () => {
			clockRef.current = settleChessClock(clockRef.current, monotonicNow());
			publishClock();
		};
		const timer = setInterval(tick, 200);
		document.addEventListener("visibilitychange", tick);
		window.addEventListener("focus", tick);
		return () => {
			clearInterval(timer);
			document.removeEventListener("visibilitychange", tick);
			window.removeEventListener("focus", tick);
			clockRef.current = pauseChessClock(clockRef.current, monotonicNow());
		};
	}, [
		O.initialSeconds,
		I,
		o,
		c,
		N.length > 0
	]), v.useEffect(() => {
		if (O.initialSeconds === 0 || I || o !== `play` || c === `analysis` || N.length === 0) return;
		const timedOutSide = re <= 0 ? "w" : ae <= 0 ? "b" : null;
		if (!timedOutSide) return;
		const end = evaluateTimeoutResult(Ct, timedOutSide);
		L(end.reason);
		se((meta) => ({ ...meta, result: end.result }));
		xd.playGameEnd(end.winner === "draw" ? false : c !== "ai" || S === end.winner);
	}, [re, ae, O.initialSeconds, I, o, c, N.length, Ct, S]), v.useEffect(() => {
		if (!I || o !== `play`) {
			setEndDialogReady(!1);
			return;
		}
		const lower = I.toLowerCase();
		const instant = lower.includes("resign") || lower.includes("time") || lower.includes("agreement");
		const delay = instant ? 200 : 1400;
		const timer = setTimeout(() => setEndDialogReady(!0), delay);
		return () => clearTimeout(timer);
	}, [I, o, A]), v.useEffect(() => {
		setMobileDrawer(null);
	}, [o]), v.useEffect(() => {
		if (tickerRef.current) {
			tickerRef.current.scrollTo({ left: tickerRef.current.scrollWidth, behavior: "smooth" });
		}
	}, [bt, U.length]), v.useEffect(() => {
		// Restore active bot/live game after accidental PWA refresh
		if (o !== "play" || c !== "analysis") return;
		try {
			const raw = sessionStorage.getItem("forkwise_active_game_v1");
			if (!raw) {
				s("play-setup");
				return;
			}
			const saved = JSON.parse(raw);
			if (saved && saved.mode === "ai" && Array.isArray(saved.moves)) {
				const foundBot = mu.find((b) => b.id === saved.botId) || mu[1];
				_(foundBot);
				C(saved.humanColor === "b" ? "b" : "w");
				p(saved.humanColor === "b" ? "b" : "w");
				l("ai");
				if (saved.gameId) j(saved.gameId);
				if (saved.initialFen) M(saved.initialFen);
				le(saved.moves);
				de(saved.moves.length);
				if (saved.meta) se(saved.meta);
			} else {
				s("play-setup");
			}
		} catch {
			s("play-setup");
		}
	}, []), v.useEffect(() => {
		// Persist active bot game so accidental refresh resumes seamlessly
		if (o !== "play" || c !== "ai") return;
		try {
			if (I) {
				sessionStorage.removeItem("forkwise_active_game_v1");
			} else {
				sessionStorage.setItem("forkwise_active_game_v1", JSON.stringify({
					mode: c,
					botId: g.id,
					humanColor: S,
					gameId: A,
					initialFen: ce,
					moves: N,
					meta: oe,
				}));
			}
		} catch {}
	}, [o, c, g.id, S, A, ce, N, oe, I]), v.useEffect(() => {
		let e = ht.current;
		if (ht.current = {
			gameId: A,
			ply: bt
		}, !Et || e.gameId !== A || e.ply === bt) return;
		if (mt.current) {
			mt.current = !1;
			return;
		}
		let t = bt > e.ply ? bt - 1 : e.ply - 1, n = U[t];
		n ? bt < e.ply ? xd.playMove() : n.isCheck ? xd.playCheck() : n.isPromotion ? xd.playPromote() : n.isCastle ? xd.playCastle() : n.isCapture ? xd.playCapture() : xd.playMove() : xd.playMove();
	}, [
		bt,
		A,
		Et,
		U
	]), v.useEffect(() => {
		let holdKey = null, delayId = null, repeatId = null;
		const stopHold = () => {
			holdKey = null;
			if (delayId !== null) { window.clearTimeout(delayId); delayId = null; }
			if (repeatId !== null) { window.clearInterval(repeatId); repeatId = null; }
		};
		const step = (key) => {
			if (key === `ArrowLeft`) {
				P ? F((v) => v ? { ...v, viewPly: Math.max(0, v.viewPly - 1) } : null) : de((v) => Math.max(0, v - 1));
			} else {
				P ? F((v) => v ? { ...v, viewPly: Math.min(v.moves.length, v.viewPly + 1) } : null) : de((v) => Math.min(N.length, v + 1));
			}
		};
		const startHold = (key) => {
			if (holdKey === key) return;
			stopHold();
			holdKey = key;
			delayId = window.setTimeout(() => {
				delayId = null;
				if (holdKey !== key) return;
				step(key);
				repeatId = window.setInterval(() => {
					if (holdKey !== key) return;
					step(key);
				}, 115);
			}, 240);
		};
		const e = (ev) => {
			if (ev.defaultPrevented || ev.target instanceof HTMLTextAreaElement || ev.target instanceof HTMLInputElement || ev.target instanceof HTMLSelectElement || (ev.target instanceof HTMLElement && ev.target.isContentEditable) || document.querySelector(`dialog[open]`) || !Et) return;
			if (ev.key === `ArrowLeft` || ev.key === `ArrowRight`) {
				ev.preventDefault();
				if (ev.repeat) return;
				step(ev.key);
				startHold(ev.key);
			} else if (ev.key === `ArrowUp`) {
				ev.preventDefault();
				P ? F((v) => v ? { ...v, viewPly: 0 } : null) : de(0);
			} else if (ev.key === `ArrowDown`) {
				ev.preventDefault();
				P ? F((v) => v ? { ...v, viewPly: v.moves.length } : null) : de(N.length);
			} else if (ev.key.toLowerCase() === `f`) {
				p((v) => v === `w` ? `b` : `w`);
			}
		};
		const up = (ev) => { if (ev.key === holdKey) stopHold(); };
		return window.addEventListener(`keydown`, e), window.addEventListener(`keyup`, up), window.addEventListener(`blur`, stopHold), () => {
			stopHold();
			window.removeEventListener(`keydown`, e);
			window.removeEventListener(`keyup`, up);
			window.removeEventListener(`blur`, stopHold);
		};
	}, [
		Et,
		N.length,
		P
	]), v.useEffect(() => {
		if (o !== `analysis` && o !== `review` || ge || !me || ct) {
			ft.current?.stop(), Se(!1);
			return;
		}
		let e = ft.current;
		if (!e) return;
		let t = !1;
		if (R([]), Se(!0), new z(G).isGameOver()) {
			Se(!1);
			return;
		}
		let n = setTimeout(() => {
			e.analyzePosition(G, V.engineConfig, (e) => {
				t || R(e);
			}).finally(() => {
				t || Se(!1);
			});
		}, 120);
		return () => {
			t = !0, clearTimeout(n), e.stop();
		};
	}, [
		G,
		Et,
		ge,
		c,
		me,
		ct,
		V.engineConfig
	]);
	let tn = v.useCallback((t = c, n = b, r = g, control = O) => {
		pt.current = !0, B.current?.stop(), ft.current?.stop();
		let i = new z(), a = n === `random` ? Math.random() < .5 ? `w` : `b` : n;
		j(`game-${Date.now()}`), se({
			white: t === `ai` ? a === `w` ? e.displayName : `${r.name} (${r.elo})` : t === `pvp` ? `Friend 1` : `White`,
			black: t === `ai` ? a === `b` ? e.displayName : `${r.name} (${r.elo})` : t === `pvp` ? `Friend 2` : `Black`,
			event: t === `ai` ? `vs Stockfish 19` : t === `pvp` ? `Local Pass & Play` : `Analysis Session`,
			site: `Forkwise`,
			date: new Date().toISOString().slice(0, 10).replace(/-/g, `.`),
			round: `?`,
			result: `*`,
			whiteElo: t === `ai` && a === `b` ? r.elo : void 0,
			blackElo: t === `ai` && a === `w` ? r.elo : void 0,
			timeControl: control.initialSeconds > 0 ? `${control.initialSeconds}+${control.incrementSeconds || 0}` : void 0
		}), M(i.fen()), le([]), de(0), pe([]), F(null), L(null), E(null), te(null), we(null), Ee(null), lt(!1), ee(!1), setHintsUsed(0), C(a), t === `ai` ? p(a) : t === `pvp` && p(`w`), clockRef.current = createChessClock(control.initialSeconds), ie(control.initialSeconds), k(control.initialSeconds);
	}, [
		c,
		b,
		O.initialSeconds,
		e.displayName,
		g
	]), rn = (e, t, n) => {
		if (t.isGameOver()) {
			if (t.isCheckmate()) {
				let t = !n || e.color !== n;
				xd.playGameEnd(t);
			} else xd.playGameEnd(!1);
		} else e.isCheck ? xd.playCheck() : e.isPromotion ? xd.playPromote() : e.isCastle ? xd.playCastle() : e.isCapture ? xd.playCapture() : xd.playMove();
	}, on = v.useCallback((e, t, n) => {
		if (I && c !== `analysis` || !St && c !== `analysis`) return !1;
		let r = c === `analysis` && (!!P || ue < N.length), i = G, a = r ? U.slice(0, bt) : N, o = new z(i);
		try {
			if (c !== "analysis" && O.initialSeconds > 0) {
				clockRef.current = settleChessClock(clockRef.current, monotonicNow());
				if (clockRef.current[o.turn()] <= 0) { publishClock(); return false; }
			}
			let s = o.move({
				from: e,
				to: t,
				promotion: n || `q`
			});
			if (!s) return xd.playIllegal(), !1;
			let l = a.length + 1, u = {
				ply: l,
				moveNumber: Math.ceil(l / 2),
				color: s.color,
				san: s.san,
				uci: `${s.from}${s.to}${s.promotion || ``}`,
				from: s.from,
				to: s.to,
				fenBefore: i,
				fenAfter: o.fen(),
				isCapture: !!s.captured,
				isCheck: o.inCheck(),
				isCastle: s.flags.includes(`k`) || s.flags.includes(`q`),
				isPromotion: !!s.promotion
			};
			if (r) {
				let e = [...a, u];
				return mt.current = !0, F({
					branchPly: P ? P.branchPly : ue,
					moves: e,
					viewPly: e.length
				}), rn(u, o), !0;
			}
			let d = [...N, u];
			if (c !== "analysis" && O.initialSeconds > 0) {
				clockRef.current = completeChessClockMove(clockRef.current, s.color, O.incrementSeconds, monotonicNow(), `${A}:${d.length}`);
				publishClock();
			}
			if (mt.current = !0, le(d), de(d.length), pe([]), we(null), rn(u, o, c === `ai` ? S === `w` ? `b` : `w` : void 0), c !== `analysis`) {
				if (o.isCheckmate()) {
					let e = s.color;
					L(`Checkmate. ${e === `w` ? `White` : `Black`} wins!`), se((t) => ({
						...t,
						result: e === `w` ? `1-0` : `0-1`
					}));
				} else o.isStalemate() ? (L(`Draw by Stalemate`), se((e) => ({
					...e,
					result: `1/2-1/2`
				}))) : o.isThreefoldRepetition() || (() => {
					let e = (e) => e.split(` `).slice(0, 4).join(` `), t = e(o.fen());
					return [ce, ...a.map((e) => e.fenAfter)].filter((n) => e(n) === t).length >= 2;
				})() ? (L(`Draw by Threefold Repetition`), se((e) => ({
					...e,
					result: `1/2-1/2`
				}))) : o.isInsufficientMaterial() ? (L(`Draw by Insufficient Material`), se((e) => ({
					...e,
					result: `1/2-1/2`
				}))) : o.isDraw() ? (L(`Draw by 50-Move Rule`), se((e) => ({
					...e,
					result: `1/2-1/2`
				}))) : c === `pvp` && m && p(o.turn());
			}
			return !0;
		} catch {
			return xd.playIllegal(), !1;
		}
	}, [
		I,
		c,
		ce,
		St,
		P,
		ue,
		N,
		G,
		U,
		bt,
		O.incrementSeconds,
		S,
		m
	]);
	v.useEffect(() => {
		if (o !== `play` || c !== `ai` || I) return;
		let e = S === `w` ? `b` : `w`;
		if (Ct.turn() !== e || Ct.isGameOver()) return;
		let t = !1;
		ee(!0);
		let n = B.current;
		if (!n) return;
		let r = setTimeout(async () => {
			try {
				let e = await n.getBestMove(W, y);
				if (t || !e || e.length < 4) return;
				let r = e.slice(0, 2), i = e.slice(2, 4), a = e.length > 4 ? e[4] : void 0;
				on(r, i, a);
			} finally {
				t || ee(!1);
			}
		}, 240);
		return () => {
			t = !0, clearTimeout(r);
		};
	}, [
		o,
		c,
		I,
		S,
		Ct,
		W,
		y,
		on
	]), v.useEffect(() => {
		if (T) {
			if (o !== `play` || c !== `ai` || I) E(null);
			else if (!(w || Ct.turn() !== S)) {
				E(null);
				try {
					new z(W).move(T), on(T.from, T.to, T.promotion);
				} catch {}
			}
		}
	}, [
		T,
		o,
		c,
		I,
		w,
		Ct,
		S,
		W,
		on
	]);
	let sn = () => {
		if (w) return;
		if (E(null), P) {
			P.viewPly <= P.branchPly ? (de(P.branchPly), F(null)) : F({
				...P,
				viewPly: P.viewPly - 1
			});
			return;
		}
		if (N.length === 0) return;
		let e = c === `ai` ? Math.min(2, N.length) : 1, t = N.slice(N.length - e), n = N.slice(0, N.length - e);
		le(n), pe((e) => [...t, ...e]), de(n.length), L(null), we(null);
	}, cn = () => {
		if (w) return;
		if (P) {
			P.viewPly < P.moves.length && F({
				...P,
				viewPly: P.viewPly + 1
			});
			return;
		}
		if (fe.length === 0) return;
		let e = fe[0], t = [...N, e];
		le(t), pe((e) => e.slice(1)), de(t.length);
	};
	const hintLimit = o === `play` && c === `ai` ? (g.id === `pip` ? 3 : g.id === `aria` ? 1 : 0) : Infinity;
	const hintsRemaining = hintLimit === Infinity ? Infinity : Math.max(0, hintLimit - hintsUsed);
	const ln = async () => {
		if (w || I) return;
		if (hintLimit !== Infinity && hintsRemaining <= 0) return;
		let e = B.current;
		if (!e) return;
		let t = await e.getBestMove(G, 2850);
		if (t && t.length >= 4) {
			we({
				from: t.slice(0, 2),
				to: t.slice(2, 4)
			});
			if (hintLimit !== Infinity) setHintsUsed((n) => n + 1);
		}
	};
	let un = v.useMemo(() => {
		let opening = N.length > 0 ? wu(N.map((m) => m.san)) : { eco: "", name: "" };
		let tc = oe.timeControl || (O.initialSeconds > 0 ? `${O.initialSeconds}+${O.incrementSeconds || 0}` : void 0);
		let wElo = oe.whiteElo ?? (c === `ai` && S === `b` ? g.elo : void 0);
		let bElo = oe.blackElo ?? (c === `ai` && S === `w` ? g.elo : void 0);
		return buildAnnotatedPgn(N, {
			event: oe.event,
			site: oe.site || `Forkwise`,
			date: oe.date,
			round: oe.round || `?`,
			white: oe.white,
			black: oe.black,
			whiteElo: wElo,
			blackElo: bElo,
			result: oe.result || `*`,
			eco: opening.eco || oe.eco,
			openingName: opening.name || oe.openingName,
			timeControl: tc,
			initialFen: ce,
			analyzedMoves: Te?.moves
		});
	}, [ce, N, oe, O.initialSeconds, O.incrementSeconds, c, S, g.elo, Te]), dn = v.useCallback((t) => {
		if (N.length === 0) return;
		let n = wu(N.map((e) => e.san)), r = new Date().toISOString();
		fu({
			id: A,
			ownerId: e.id,
			white: oe.white,
			black: oe.black,
			event: oe.event,
			date: oe.date,
			result: oe.result,
			eco: n.eco,
			openingName: n.name,
			pgn: un,
			initialFen: ce,
			moves: N,
			analysisSummary: t === void 0 ? Te : t,
			createdAt: r,
			updatedAt: r
		}), H(e.id);
	}, [
		N,
		A,
		e.id,
		oe,
		un,
		ce,
		Te,
		H
	]), fn = async (t = N, n = A, r = oe, i = ce, engineConfigOverride = null) => {
		if (t.length === 0 || ct) return;
		let a = reviewEngineRef.current || ft.current;
		if (!a) {
			setAnalysisError("Analysis engine is not ready yet. Please try again in a moment.");
			return;
		}
		ft.current?.stop();
		Se(!1);
		const runId = ++analysisRunIdRef.current;
		pt.current = !1;
		setAnalysisError(null);
		setAnalysisStalled(!1);
		lt(!0);
		dt({
			done: 0,
			total: t.length + 1
		});
		F(null);
		l(`analysis`);
		s(`review`);
		try {
			let result = await _f(a, t, (done, total) => {
				if (runId !== analysisRunIdRef.current || pt.current) return;
				dt({ done, total });
			}, () => pt.current || runId !== analysisRunIdRef.current, {
				gameId: n,
				engineConfig: engineConfigOverride || V.engineConfig,
				rules: V.classificationRules
			});
			if (runId !== analysisRunIdRef.current || pt.current) return;
			lt(!1);
			if (result) {
				Ee(result);
				setMobileDrawer(null);
				let opening = wu(t.map((m) => m.san)), nowIso = new Date().toISOString();
				let exportedPgn = buildAnnotatedPgn(t, {
					event: r.event,
					site: r.site || `Forkwise`,
					date: r.date,
					round: r.round || `?`,
					white: r.white,
					black: r.black,
					whiteElo: r.whiteElo,
					blackElo: r.blackElo,
					result: r.result || `*`,
					eco: opening.eco,
					openingName: opening.name,
					timeControl: r.timeControl,
					initialFen: i,
					analyzedMoves: result.moves
				});
				fu({
					id: n,
					ownerId: e.id,
					white: r.white,
					black: r.black,
					event: r.event,
					date: r.date,
					result: r.result,
					eco: opening.eco,
					openingName: opening.name,
					pgn: exportedPgn,
					initialFen: i,
					moves: t,
					analysisSummary: result,
					createdAt: nowIso,
					updatedAt: nowIso
				}), H(e.id);
			}
		} catch (err) {
			if (runId !== analysisRunIdRef.current || pt.current) return;
			lt(!1);
			const msg = err instanceof Error && err.message ? err.message : "Unexpected engine error.";
			if (!msg.toLowerCase().includes("cancel")) {
				setAnalysisError(`Analysis failed: ${msg}`);
			}
		}
	}, mn = (e) => {
		const input = (e || "").trim();
		if (!input) return !1;
		const resetActiveMode = () => {
			pt.current = !0;
			analysisRunIdRef.current += 1;
			B.current?.stop();
			reviewEngineRef.current?.stop();
			ft.current?.stop();
			lt(!1);
			setAnalysisError(null);
			setAnalysisStalled(!1);
			E(null);
			te(null);
			ee(!1);
			try { sessionStorage.removeItem("forkwise_active_game_v1"); } catch {}
		};
		try {
			let t = new z(input);
			return resetActiveMode(), rt(null), j(`game-${Date.now()}`), se({
				white: `White`,
				black: `Black`,
				event: `FEN Position`,
				date: new Date().toISOString().slice(0, 10),
				result: `*`
			}), M(t.fen()), le([]), de(0), pe([]), we(null), F(null), L(null), Ee(null), l(`analysis`), s(`analysis`), !0;
		} catch {
			let t = Eu(input);
			return t ? (resetActiveMode(), rt(null), j(`game-${Date.now()}`), se({
				white: t.white,
				black: t.black,
				event: t.event,
				date: t.date,
				result: t.result
			}), M(t.initialFen), le(t.moves), de(t.moves.length), pe([]), we(null), F(null), L(null), Ee(null), l(`analysis`), s(`review`), !0) : !1;
		}
	}, hn = (e, t = `review`) => {
		j(e.id), se({
			white: e.white,
			black: e.black,
			event: e.event,
			date: e.date,
			result: e.result
		}), M(e.initialFen), le(e.moves), de(e.moves.length), pe([]), we(null), F(null), L(null), Ee(e.analysisSummary), l(`analysis`), s(t);
	}, gn = () => {
		mn(`[Event "Paris Opera"]
[Date "1858.11.02"]
[White "Paul Morphy"]
[Black "Duke Karl / Count Isouard"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`) && s(`review`);
	}, _n = v.useMemo(() => Sf(G), [G]), vn = f === `w` ? `b` : `w`, bn = f, xn = ve[0], Sn = !P && Te && ue > 0 ? Te.moves[ue - 1] : void 0;
	v.useEffect(() => {
		Sn ? be({
			cp: Sn.evaluationAfter,
			mate: Sn.mateAfter
		}) : !P && ue === 0 && N.length === 0 ? be({
			cp: 0,
			mate: null
		}) : xn && (xn.depth >= 8 || xn.scoreMate !== null) && be({
			cp: xn.scoreCp,
			mate: xn.scoreMate
		});
	}, [
		Sn,
		P,
		ue,
		N.length,
		xn
	]);
	v.useEffect(() => {
		o !== `review` && setBestLineArrow(null);
	}, [o]);
	let wn = ye.cp, En = ye.mate, tr = v.useMemo(() => {
		if (!me || o !== `analysis` && o !== `review`) return null;
		let e = P ? void 0 : Te?.moves[ue];
		return e?.bestMoveUci && e.bestMoveUci.length >= 4 ? {
			from: e.bestMoveUci.slice(0, 2),
			to: e.bestMoveUci.slice(2, 4)
		} : c === `analysis` && xn?.pv[0] && xn.pv[0].length >= 4 ? {
			from: xn.pv[0].slice(0, 2),
			to: xn.pv[0].slice(2, 4)
		} : null;
	}, [
		o,
		me,
		P,
		Te,
		ue,
		c,
		xn
	]), nr = o === `review` && Sn ? {
		square: Sn.to,
		classification: Sn.moveClassification
	} : null, rr = bt > 0 ? {
		from: U[bt - 1].from,
		to: U[bt - 1].to
	} : null, ar = (!I || c === `analysis`) && (c === `analysis` || St && (c === `pvp` || c === `ai`)), or = c === `ai` && o === `play` ? S : `both`, sr = (t) => o === `play` && c === `ai` ? t === S ? e.displayName : `${g.name} (${g.elo})` : t === `w` ? oe.white : oe.black, matchBotByName = (name) => {
		let normalized = (name || ``).trim().toLowerCase();
		if (!normalized) return null;
		return mu.find((bot) => {
			let bName = bot.name.toLowerCase();
			return normalized === bName || normalized === `${bName} (${bot.elo})` || normalized.startsWith(`${bName} (`);
		}) || null;
	}, safeInitials = (name, color) => {
		let clean = (name || ``).replace(/[^a-zA-Z0-9\s]/g, ``).trim();
		if (!clean) return playerInitials(name, color);
		let parts = clean.split(/\s+/).filter(Boolean);
		if (!parts.length) return color.toUpperCase();
		return parts.map((w) => w[0]).slice(0, 2).join(``).toUpperCase();
	}, lr = (e) => {
		let displayName = sr(e), t = !I && wt.turn() === e, n = e === `w` ? _n.capturedByWhite : _n.capturedByBlack, r = e === `w` ? _n.whiteAdvantage : -_n.whiteAdvantage, i = e === `w` ? re : ae, a = o === `play` && c === `ai` && e !== S, matchedBot = a ? g : matchBotByName(displayName), s = a && w;
		return J.jsxs(`div`, {
			className: `fw-player-strip flex items-center justify-between px-3 py-2 rounded-xl border transition ${t ? `bg-slate-800/90 border-emerald-500/40 shadow-md` : `bg-slate-900/70 border-white/10`}`,
			children: [J.jsxs(`div`, {
				className: `flex items-center gap-2.5 min-w-0`,
				children: [matchedBot ? J.jsx(hu, {
					bot: matchedBot,
					className: `w-8 h-8`
				}) : J.jsx(`div`, {
					className: `w-7 h-7 rounded-lg flex items-center justify-center border shrink-0 ${e === `w` ? `bg-slate-100 text-slate-900 border-slate-300` : `bg-slate-800 text-white border-slate-600`}`,
					children: J.jsx(`span`, {
						className: `text-xs font-bold`,
						children: safeInitials(displayName, e)
					})
				}), J.jsxs(`div`, {
					className: `flex flex-col min-w-0`,
					children: [J.jsxs(`div`, {
						className: `flex items-center gap-2`,
						children: [J.jsx(`span`, {
							className: `text-sm font-semibold text-white truncate`,
							children: displayName
						}), s && J.jsx(`span`, {
							className: `text-[11px] text-sky-400 animate-pulse font-medium`,
							children: `Thinking...`
						})]
					}), J.jsxs(`div`, {
						className: `fw-captured-pieces`,
						children: [n.map((t, idx) => J.jsx(`div`, {
							className: `fw-captured-piece`,
							style: {
								marginLeft: idx > 0 ? (n[idx - 1] === t ? `-12px` : `2px`) : `0px`,
								zIndex: idx + 1,
								position: `relative`
							},
							children: J.jsx(ol, {
								type: t,
								color: e === `w` ? `b` : `w`,
								theme: V.pieceTheme
							})
						}, idx)), r > 0 && J.jsxs(`span`, {
							className: `text-[11px] font-bold text-slate-300 ml-1`,
							children: [`+`, r]
						})]
					})]
				})]
			}), O.initialSeconds > 0 && o === `play` && J.jsx(`div`, {
				className: `font-mono text-base font-bold px-2.5 py-1 rounded-lg border ${t ? `bg-emerald-500/15 border-emerald-500/40 text-emerald-300` : `bg-slate-950/80 border-white/10 text-slate-400`}`,
				children: function(e) {
					let t = Math.max(0, Math.floor(e));
					return `${Math.floor(t / 60)}:${(t % 60).toString().padStart(2, `0`)}`;
				}(i)
			})]
		});
	}, ur = (e) => `w-full px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-2.5 transition cursor-pointer ${e ? `bg-emerald-600 text-white shadow` : `text-slate-300 hover:text-white hover:bg-slate-800/80`}`, dr = (e) => `flex-1 py-2 flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition cursor-pointer ${e ? `text-emerald-400` : `text-slate-400 hover:text-white`}`, fr = V.themeMode === `light` || (V.themeMode === `system` && systemPrefersLight), isInlineReview = o === `review` && mobileDrawer !== `options`, showMobileDrawer = Boolean(mobileDrawer) && !isInlineReview;
	return J.jsxs(`div`, {
		className: `fw-app min-h-[100dvh] w-full overflow-x-hidden bg-[#0b1120] text-slate-100 flex ${o === `landing` ? `fw-home-shell` : ``} ${fr ? `forkwise-light` : ``}`,
		children: [
			J.jsx(`a`, {
				className: `fw-skip-link`,
				href: `#main-content`,
				children: `Skip to content`
			}),
			J.jsxs(`div`, {
				id: `workspace-content`,
				className: `flex-1 flex flex-col min-w-0 ${Et && o !== `review` ? `h-[100dvh] overflow-hidden lg:h-auto lg:overflow-visible pb-[58px] lg:pb-0` : `pb-16 lg:pb-0`}`,
				children: [
					!u && J.jsx(`header`, {
						className: `sticky top-0 w-full shrink-0 border-b border-[var(--line)] bg-[var(--surface-inset)] z-40`,
						children: J.jsxs(`div`, {
							className: `max-w-[1400px] mx-auto px-3 sm:px-4 h-14 flex items-center justify-between gap-3`,
							children: [
								J.jsxs(`button`, {
									type: `button`,
									"aria-label": `Forkwise home`,
									onClick: () => safeNav(`play-setup`),
									className: `flex items-center gap-2 cursor-pointer shrink-0 rounded-lg focus-visible:outline-none`,
									children: [J.jsx(`div`, {
										className: `w-8 h-8 rounded-lg bg-emerald-600 flex items-center justify-center shadow`,
										children: J.jsx(`span`, {
											className: `text-base font-black text-white leading-none`,
											"aria-hidden": `true`,
											children: `♞`
										})
									}), J.jsxs(`span`, {
										className: `text-sm sm:text-base font-extrabold tracking-tight text-white`,
										children: [`Fork`, J.jsx(`span`, {
											className: `text-emerald-400`,
											children: `wise`
										})]
									})]
								}),
								J.jsx(`nav`, {
									"aria-label": `Primary navigation`,
									className: `hidden lg:flex items-center gap-1 min-w-0`,
									children: DESKTOP_PRIMARY_NAV.map(({ id, label }) => {
										const Icon = id === "play-setup" ? fi : id === "analyse" ? Microscope : id === "library" ? cr : id === "analysis" ? xt : id === "openings" ? vt : id === "broadcasts" ? Radio : id === "training" ? yn : ta;
										const active = isRouteActive(o, id, "desktop");
										return J.jsxs(`button`, {
											type: `button`,
											onClick: () => safeNav(id),
											"aria-current": active ? "page" : undefined,
											className: `px-2.5 xl:px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition cursor-pointer ${active ? `bg-emerald-600 text-white shadow` : `text-slate-300 hover:text-white hover:bg-slate-800/80`}`,
											children: [J.jsx(Icon, { className: `w-3.5 h-3.5 shrink-0`, "aria-hidden": `true` }), label]
										}, id);
									})
								}),
								J.jsxs(`div`, {
									className: `flex items-center gap-1.5 shrink-0`,
									children: [Et && J.jsxs(`details`, {
										ref: boardToolsRef,
										className: `fw-board-tools`,
										children: [J.jsxs(`summary`, { "aria-label": `Board tools`, children: [J.jsx(ta, { className: `w-4 h-4`, "aria-hidden": `true` }), ` Board tools`] }), J.jsxs(`div`, {
											className: `fw-board-tools-panel`,
											children: [
												J.jsxs(`label`, { children: [`Piece style`, J.jsx(`select`, {
													value: V.pieceTheme,
													onChange: (e) => _t({
														...V,
														pieceTheme: e.target.value
													}),
													className: `bg-slate-900 border border-white/10 rounded-lg px-2 py-1 text-xs text-slate-200 cursor-pointer`,
													title: `Piece Style`,
													children: Object.entries(al).map(([e, t]) => J.jsx(`option`, {
														value: e,
														children: t.name
													}, e))
												})] }),
												J.jsxs(`label`, { children: [`Board theme`, J.jsx(`select`, {
													value: V.boardTheme,
													onChange: (e) => _t({
														...V,
														boardTheme: e.target.value
													}),
													className: `bg-slate-900 border border-white/10 rounded-lg px-2 py-1 text-xs text-slate-200 cursor-pointer`,
													title: `Board Theme`,
													children: Object.entries(sl).map(([e, t]) => J.jsx(`option`, {
														value: e,
														children: t.name
													}, e))
												})] }),
												J.jsxs(`label`, { children: [`Sound theme`, J.jsxs(`select`, {
													value: V.soundPack || `classic`,
													onChange: (e) => {
														const nextPack = e.target.value;
														xd.pack = nextPack;
														xd.playCapture();
														_t({
															...V,
															soundPack: nextPack
														});
													},
													className: `bg-slate-900 border border-white/10 rounded-lg px-2 py-1 text-xs text-slate-200 cursor-pointer`,
													title: `Sound Theme`,
													children: [
														J.jsx(`option`, { value: `classic`, children: `Classic Wood (Original)` }),
														J.jsx(`option`, { value: `lichess`, children: `Lichess Standard` }),
														J.jsx(`option`, { value: `studio`, children: `Crisp Studio` }),
														J.jsx(`option`, { value: `soft`, children: `Soft Felt` })
													]
												})] }),
												J.jsxs(`button`, {
													onClick: () => p((e) => e === `w` ? `b` : `w`),
													className: `p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-white/10 text-slate-300 cursor-pointer`,
													title: `Flip Board (F)`,
													children: [J.jsx(bi, { className: `w-4 h-4` }), ` Flip board`]
												}),
												J.jsxs(`button`, {
													onClick: () => _t({
														...V,
														soundEnabled: !V.soundEnabled
													}),
													className: `p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-white/10 text-slate-300 cursor-pointer`,
													title: `Toggle Sound`,
													children: [
														V.soundEnabled ? J.jsx(eo, { className: `w-4 h-4 text-emerald-400` }) : J.jsx(no, { className: `w-4 h-4 text-slate-500` }),
														` Sound `,
														V.soundEnabled ? `on` : `off`
													]
												}),
												J.jsxs(`button`, {
													onClick: () => d(!0),
													className: `p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-white/10 text-slate-300 cursor-pointer`,
													title: `Zen Focus Mode`,
													children: [J.jsx(Cn, { className: `w-4 h-4` }), ` Focus mode`]
												}),
												J.jsxs(`button`, {
													onClick: () => {
														xd.pack = `classic`;
														_t({
															...V,
															boardTheme: `classic`,
															pieceTheme: `cburnett`,
															soundPack: `classic`,
															soundEnabled: !0,
															defaultOrientation: `w`
														});
														p(`w`);
													},
													className: `p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-white/10 text-slate-300 cursor-pointer`,
													title: `Reset board, pieces & sound to default`,
													children: [J.jsx(ya, { className: `w-4 h-4` }), ` Reset to default`]
												})
											]
										})]
									}), J.jsxs(`div`, {
										ref: notifRef,
										className: `relative`,
										children: [
											J.jsx(`button`, {
												ref: notifBtnRef,
												type: `button`,
												"aria-label": `Notifications`,
												"aria-expanded": notifOpen,
												onClick: () => setNotifOpen((v) => !v),
												className: `w-9 h-9 rounded-xl bg-slate-900 hover:bg-slate-800 border border-[var(--line)] flex items-center justify-center text-slate-200 cursor-pointer transition`,
												children: J.jsx(Bell, { className: `w-4 h-4`, "aria-hidden": `true` })
											}),
											notifOpen && J.jsxs(`div`, {
												role: `region`,
												"aria-label": `Notifications`,
												className: `fw-account-panel right-0 top-11 w-72 p-3`,
												children: [
													J.jsxs(`div`, {
														className: `flex items-center justify-between pb-2 mb-2 border-b border-[var(--line)]`,
														children: [
															J.jsx(`span`, { className: `text-xs font-bold text-white`, children: `Notifications` }),
															J.jsx(`span`, { className: `text-[10px] text-slate-400`, children: `0 unread` })
														]
													}),
													J.jsxs(`div`, {
														className: `py-5 text-center flex flex-col items-center gap-1.5`,
														children: [
															J.jsx(Bell, { className: `w-6 h-6 text-slate-500`, "aria-hidden": `true` }),
															J.jsx(`p`, { className: `text-xs font-semibold text-slate-300`, children: `No new notifications` }),
															J.jsx(`p`, { className: `text-[11px] text-slate-500`, children: `Friend challenges, invites & updates will appear here.` })
														]
													})
												]
											})
										]
									}), J.jsx(ExtraNavigation, { screen: o, navigate: safeNav })]
								})
							]
						})
					}),
					u && J.jsxs(`button`, {
						onClick: () => d(!1),
						className: `fixed top-3 right-3 z-40 px-3 py-1.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-white/15 text-xs text-slate-200 flex items-center gap-1.5 shadow-lg cursor-pointer`,
						children: [J.jsx(Tn, { className: `w-3.5 h-3.5` }), `Exit Zen`]
					}),
					J.jsxs(`main`, {
						id: `main-content`,
						tabIndex: -1,
						className: `flex-1 flex flex-col min-w-0 focus:outline-none`,
						children: [
					J.jsxs(v.Suspense, {
						fallback: ROUTE_FALLBACK,
						children: [
							(o === `analyse` || o === `image-analysis`) && J.jsx(Y, {
								ownerId: e.id,
								boardTheme: V.boardTheme,
								pieceTheme: V.pieceTheme,
								initialTab: o === `image-analysis` ? `image` : `pgn`,
								incomingImageDataUrl: ot,
								onClearIncomingImage: () => st(null),
								onImportPgnOrFen: mn,
								onStartBlankBoard: () => {
									setMissingPositionId(null), rt(null), tn(`analysis`), l(`analysis`), s(`analysis`);
								},
								onLoadSampleGame: gn,
								onConfirmPosition: gt
							}),
							o === `openings` && J.jsx(vd, {
								games: n,
								onLoadOpeningPgn: (e) => {
									mn(e);
								}
							}),
							o === `broadcasts` && J.jsx(BroadcastsScreen, {
								onOpenPgn: (pgn) => {
									if (mn(pgn)) {
										setMissingPositionId(null);
										s(`review`);
									}
								}
							}),
							o === `performance` && J.jsx(yd, {
								games: n,
								onGoAnalyse: () => safeNav(`analyse`)
							}),
							o === `weaknesses` && J.jsx(tf, {
								games: n,
								onPracticeWeakness: () => safeNav(`training`),
								onJumpToGamePly: (e, t) => {
									let r = n.find((t) => t.id === e);
									r && (hn(r, `review`), de(t));
								},
								onGoAnalyse: () => safeNav(`analyse`)
							}),
							(o === `training` || o === `puzzles`) && J.jsx(Ed, {
								title: o === `training` ? `Training Centre — Retry My Mistake` : `Game-Derived Puzzles`,
								games: n,
								boardTheme: V.boardTheme,
								pieceTheme: V.pieceTheme,
								initialPuzzleId: et,
								onGoAnalyse: () => safeNav(`analyse`)
							}),
							o === `dashboard` && J.jsx(xu, {
								user: e,
								games: n,
								onNavigate: (e) => {
									safeNav(e);
								},
								onOpenGame: hn,
								onStartPlay: () => safeNav("play-setup")
							}),
							o === `library` && J.jsx(nd, {
								games: n,
								ownerId: e.id,
								onImportGames: (t) => {
									t.forEach((e) => fu(e)), H(e.id);
								},
								onOpenGame: hn,
								onDeleteGame: (t) => {
									deleteSavedGame(t), H(e.id);
								},
								onReanalyzeGame: (e) => {
									hn(e, `review`), fn(e.moves, e.id, {
										white: e.white,
										black: e.black,
										event: e.event,
										date: e.date,
										result: e.result
									}, e.initialFen);
								}
							}),
							o === `settings` && J.jsx(bd, {
								preferences: V,
								onUpdatePreferences: _t,
								onNavigate: safeNav
							})
						]
					}),
					o === "play-setup" && J.jsx(PlaySetupScreen, {
						groups: vf, defaultBot: g, defaultTime: O, defaultName: e.displayName,
						onOnline: openOnline,
						onStartBot: (bot, color, control) => {
							_(bot); x(color); ne(control); l("ai"); tn("ai", color, bot, control); s("play");
						},
						onStartLocal: (control, autoFlip) => {
							ne(control); h(autoFlip); l("pvp"); tn("pvp", "w", g, control); s("play");
						}
					}),
					o === "online" && J.jsx(v.Suspense, {
						fallback: J.jsx(`div`, { className: `fw-loading`, role: `status`, children: `Loading online game…` }),
						children: J.jsx(OnlineGameScreen, {
							id: onlineId, defaultName: e.displayName, boardTheme: V.boardTheme, pieceTheme: V.pieceTheme,
							onOpenGame: openOnline,
							onNewGame: () => safeNav("play-setup"),
							onReview: (pgn) => { if (mn(pgn)) s("review"); }
						}, onlineId || `online-empty`)
					}),
					o === `landing` && J.jsx(hd, {
						recentGame: n[0],
						onOpenGame: hn,
						onNavigate: (e) => {
							safeNav(e);
						},
						onStartPlay: () => safeNav("play-setup"),
						onLoadSampleGame: gn
					}),
					o === `report` && J.jsx(dd, {
						onGoAnalyse: () => safeNav("analyse"),
						summary: Te,
						moves: N,
						gameMeta: oe,
						onJumpToPly: (e) => {
							F(null), de(e), l(`analysis`), s(`review`);
						},
						onReanalyze: () => fn()
					}),
					Et && J.jsxs(`div`, {
						className: `fw-board-stage ${o === `review` ? `fw-board-stage--review` : ``} flex-1 min-h-0 max-w-[1360px] w-full mx-auto px-0.5 py-1 lg:px-4 lg:py-5 flex flex-col ${o === `review` ? `justify-start gap-4 pb-4` : `justify-center`} lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start`,
						children: [J.jsx(`div`, {
							className: `${u ? `lg:col-span-12` : `lg:col-span-7`} w-full flex justify-center`,
							children: J.jsxs(`div`, {
							className: `fw-board-stack flex flex-col gap-1.5 lg:gap-2 w-full max-w-[700px] min-w-0`,
								children: [
									J.jsx(`div`, {
										className: `fw-move-ticker bg-slate-900/80 border border-white/10 rounded-lg px-2 h-[34px] flex items-center ${u ? `` : isInlineReview ? `md:hidden` : `lg:hidden`}`,
										children: U.length === 0 ? J.jsx(`span`, {
											className: `text-[11px] text-slate-500 px-1`,
											children: `Moves appear here`
										}) : J.jsx(`div`, {
											ref: tickerRef,
											className: `fw-no-scrollbar flex-1 flex items-center gap-1.5 overflow-x-auto whitespace-nowrap text-[11px] font-mono`,
											children: U.map((mv, idx) => J.jsxs(`button`, {
												onClick: () => P ? F({ ...P, viewPly: mv.ply }) : de(mv.ply),
												className: `shrink-0 px-2 py-0.5 rounded transition cursor-pointer ${bt === mv.ply ? `bg-emerald-600/35 text-emerald-200 font-bold` : `text-slate-300 hover:bg-slate-800`}`,
												children: [
													mv.color === `w` ? `${mv.moveNumber}. ` : ``,
													mv.san
												]
											}, idx))
										})
									}),
									lr(vn),
									J.jsxs(`div`, {
										className: `relative flex items-stretch gap-1.5`,
										children: [
											J.jsxs(`div`, {
												className: `relative flex-1 min-w-0`,
												children: [
													J.jsx(pl, {
														fen: G,
														orientation: f,
														theme: V.boardTheme,
														pieceTheme: V.pieceTheme,
														interactive: ar,
														allowedColor: or,
														lastMove: rr,
														bestMoveArrow: bestLineArrow || tr,
														hintArrow: Ce,
														premoveColor: o === `play` && c === `ai` ? S : void 0,
														queuedPremove: T,
														onPremove: (e, t, n) => E({
															from: e,
															to: t,
															promotion: n
														}),
														showAnnotationTools: o === `analysis` || o === `review`,
														moveBadge: nr,
														gameResult: bt === U.length && (I || oe.result === `1-0` || oe.result === `0-1` || oe.result === `1/2-1/2`) ? { result: oe.result, reason: I } : null,
														onMove: on
													}),
													T && o === `play` && J.jsxs(`div`, {
														className: `fw-premove-status`,
														children: [J.jsxs(`span`, { children: [
															`Premove queued · `,
															T.from,
															` → `,
															T.to
														] }), J.jsx(`button`, {
															onClick: () => E(null),
															children: `Cancel premove`
														})]
													}),
													o === `play` && I && !endDialogReady && D !== A && J.jsxs(`div`, {
														className: `mt-1.5 bg-slate-900/95 border border-emerald-500/40 rounded-lg px-3 py-1.5 flex items-center justify-between gap-2 text-xs shadow-lg`,
														children: [
															J.jsx(`span`, { className: `font-semibold text-white truncate`, children: I }),
															J.jsx(`button`, {
																onClick: () => setEndDialogReady(!0),
																className: `text-emerald-300 font-bold shrink-0 cursor-pointer`,
																children: `Result`
															})
														]
													}),
													o === `play` && c === `ai` && !I && Ct.turn() !== S && !T && J.jsx(`p`, {
														className: `fw-premove-help hidden lg:block`,
														children: `Opponent’s turn. Select one of your pieces to queue a premove.`
													}),
													I && o === `play` && D === A && J.jsxs(`div`, {
														className: `mt-2 bg-slate-900/95 border border-emerald-500/30 rounded-xl px-3 py-2 flex items-center justify-between gap-2 shadow-xl`,
														children: [J.jsxs(`div`, { className: `min-w-0`, children: [J.jsx(`div`, {
															className: `text-xs lg:text-sm font-bold text-white truncate`,
															children: I
														}), J.jsx(`div`, {
															className: `hidden lg:block text-xs text-slate-400`,
															children: `Run Game Review to inspect classifications, accuracy, and expected Elo.`
														})] }), J.jsx(`div`, {
															className: `flex items-center gap-2 shrink-0`,
															children: J.jsx(`button`, {
																onClick: () => te(null),
																className: `px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer`,
																children: `Result`
															})
														})]
													})
												]
											}),
											(o === `analysis` || o === `review`) && me && !u && J.jsx(`div`, {
												className: `flex absolute top-0 bottom-0 left-[calc(100%+6px)] sm:left-[calc(100%+8px)]`,
												children: J.jsx(Su, {
													scoreCp: wn,
													scoreMate: En,
													orientation: f
												})
											})
										]
									}),
									lr(bn)
								]
							})
						}), !u && J.jsxs(`div`, {
							role: showMobileDrawer ? `dialog` : undefined,
							"aria-modal": showMobileDrawer ? `true` : undefined,
							"aria-label": showMobileDrawer ? (mobileDrawer === `options` ? `Game Options` : mobileDrawer === `review` ? `Game Review` : mobileDrawer === `engine` ? `Engine Analysis` : `Moves and Controls`) : undefined,
							className: `${showMobileDrawer ? `fixed inset-x-0 bottom-[calc(58px+env(safe-area-inset-bottom,0px))] z-50 max-h-[72dvh] overflow-y-auto rounded-t-2xl border-t border-white/15 bg-slate-950 p-3 shadow-2xl flex` : isInlineReview ? `flex w-full max-w-[740px] mx-auto px-1 pb-2` : `hidden`} lg:static lg:inset-auto lg:z-auto lg:max-h-none lg:max-w-none lg:mx-0 lg:overflow-visible lg:rounded-none lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none lg:flex lg:col-span-5 flex-col gap-3`,
							children: [
								showMobileDrawer && J.jsxs(`div`, {
									className: `flex lg:hidden items-center justify-between pb-2 mb-2 border-b border-white/10`,
									children: [
										J.jsx(`span`, { className: `text-sm font-bold text-white capitalize`, children: mobileDrawer === `options` ? `Game Options` : mobileDrawer === `review` ? `Game Review` : mobileDrawer === `engine` ? `Engine Analysis` : `Moves & Controls` }),
										J.jsx(`button`, {
											onClick: () => setMobileDrawer(null),
											className: `px-2.5 py-1 rounded-lg bg-slate-800 text-xs font-semibold text-slate-200 cursor-pointer`,
											children: `Close`
										})
									]
								}),
								mobileDrawer === `options` && J.jsxs(`div`, {
									className: `flex flex-col gap-2 lg:hidden`,
									children: o === `play` ? (I ? [
										J.jsxs(`button`, {
											onClick: () => { setMobileDrawer(null); dn(); tn(c, S === `w` ? `b` : `w`); },
											className: `w-full py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-sm font-semibold text-white flex items-center gap-2 cursor-pointer`,
											children: [J.jsx(fi, { className: `w-4 h-4` }), `Rematch`]
										}, `opt-rematch`),
										N.length > 0 && J.jsxs(`button`, {
											onClick: () => { setMobileDrawer(null); fn(); },
											className: `w-full py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-sm font-semibold text-emerald-300 flex items-center gap-2 cursor-pointer`,
											children: [J.jsx(er, { className: `w-4 h-4` }), `Review Game`]
										}, `opt-review`),
										J.jsxs(`button`, {
											onClick: () => { setMobileDrawer(null); dn(); s("play-setup"); },
											className: `w-full py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-sm font-semibold text-white flex items-center gap-2 cursor-pointer`,
											children: [J.jsx(fi, { className: `w-4 h-4` }), `New Game`]
										}, `opt-new`),
										J.jsxs(`button`, {
											onClick: () => { setMobileDrawer(null); p((e) => e === `w` ? `b` : `w`); },
											className: `w-full py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-sm font-semibold text-slate-200 flex items-center gap-2 cursor-pointer`,
											children: [J.jsx(bi, { className: `w-4 h-4` }), `Flip Board`]
										}, `opt-flip`)
									] : [
										hintsRemaining > 0 && J.jsxs(`button`, {
											onClick: () => { setMobileDrawer(null); ln(); },
											disabled: w,
											className: `w-full py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-sm font-semibold text-emerald-300 flex items-center gap-2 cursor-pointer`,
											children: [J.jsx(Cr, { className: `w-4 h-4` }), hintLimit !== Infinity ? `Best Hint (${hintsRemaining}/${hintLimit})` : `Best Hint`]
										}, `opt-hint`),
										J.jsxs(`button`, {
											onClick: () => { sn(); setMobileDrawer(null); },
											disabled: N.length === 0 || w,
											className: `w-full py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-sm font-semibold text-white flex items-center gap-2 cursor-pointer`,
											children: [J.jsx(ya, { className: `w-4 h-4` }), `Takeback Move`]
										}, `opt-undo`),
										J.jsxs(`button`, {
											onClick: () => {
												setMobileDrawer(null);
												setConfirmAction(`draw`);
											},
											className: `w-full py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-sm font-semibold text-amber-300 flex items-center gap-2 cursor-pointer`,
											children: [J.jsx(hr, { className: `w-4 h-4` }), `Offer Draw`]
										}, `opt-draw`),
										N.length > 0 && J.jsxs(`button`, {
											onClick: () => {
												setMobileDrawer(null);
												setConfirmAction(`resign`);
											},
											className: `w-full py-2.5 px-3 rounded-xl bg-red-900/40 hover:bg-red-900/60 border border-red-500/30 text-sm font-semibold text-red-300 flex items-center gap-2 cursor-pointer`,
											children: [J.jsx(ir, { className: `w-4 h-4` }), `Resign Game`]
										}, `opt-resign`),
										J.jsxs(`button`, {
											onClick: () => { setMobileDrawer(null); p((e) => e === `w` ? `b` : `w`); },
											className: `w-full py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-sm font-semibold text-slate-200 flex items-center gap-2 cursor-pointer`,
											children: [J.jsx(bi, { className: `w-4 h-4` }), `Flip Board`]
										}, `opt-flip`)
									]) : [
										J.jsxs(`button`, {
											onClick: () => { setMobileDrawer(null); p((e) => e === `w` ? `b` : `w`); },
											className: `w-full py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-sm font-semibold text-white flex items-center gap-2 cursor-pointer`,
											children: [J.jsx(bi, { className: `w-4 h-4` }), `Flip Board`]
										}, `aopt-flip`),
										J.jsxs(`button`, {
											onClick: () => { he((v) => !v); setMobileDrawer(null); },
											className: `w-full py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-sm font-semibold text-slate-200 flex items-center gap-2 cursor-pointer`,
											children: [J.jsx(pn, { className: `w-4 h-4` }), `Engine: ${me ? `On` : `Off`}`]
										}, `aopt-eng`),
										J.jsxs(`button`, {
											onClick: () => { setMobileDrawer(null); dn(); showToast("Game saved to library."); },
											disabled: N.length === 0,
											className: `w-full py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-sm font-semibold text-slate-200 flex items-center gap-2 cursor-pointer`,
											children: [J.jsx(cr, { className: `w-4 h-4` }), `Save Game`]
										}, `aopt-save`),
										J.jsxs(`button`, {
											onClick: () => { setMobileDrawer(null); safeNav("analyse"); },
											className: `w-full py-2.5 px-3 rounded-xl bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-500/30 text-sm font-semibold text-emerald-300 flex items-center gap-2 cursor-pointer`,
											children: [J.jsx(xa, { className: `w-4 h-4` }), `Import PGN / FEN`]
										}, `aopt-import`),
										J.jsxs(`button`, {
											onClick: () => { setMobileDrawer(null); setConfirmAction(`reset-board`); },
											className: `w-full py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-sm font-semibold text-slate-200 flex items-center gap-2 cursor-pointer`,
											children: [J.jsx(fi, { className: `w-4 h-4` }), `Reset Board`]
										}, `aopt-reset`)
									]
								}),
								J.jsxs(`div`, {
									className: `${mobileDrawer === `options` ? `hidden lg:flex` : `flex`} bg-slate-900/80 border border-white/10 rounded-xl p-3.5 flex-col gap-3`,
									children: [
										o === "play" && J.jsxs("div", {
											className: "fw-current-game",
											children: [
												J.jsx("strong", { children: c === "ai" ? "vs " + g.name : "Local pass & play" }),
												J.jsx("p", { children: I ? `${O.label} · Game over` : O.label })
											]
										}),
										o === `play` && !I ? J.jsxs(`div`, {
											className: `flex flex-wrap items-center gap-2`,
											children: [
												hintsRemaining > 0 && J.jsxs(`button`, {
													type: `button`,
													onClick: ln,
													disabled: w,
													title: hintLimit !== Infinity ? `${hintsRemaining}/${hintLimit} hints remaining` : `Show best move`,
													className: `px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs font-semibold text-emerald-300 flex items-center gap-1.5 cursor-pointer`,
													children: [J.jsx(Cr, { className: `w-3.5 h-3.5` }), hintLimit !== Infinity ? `Best Hint (${hintsRemaining}/${hintLimit})` : `Best Hint`]
												}),
												N.length > 0 && J.jsxs(`button`, {
													type: `button`,
													onClick: sn,
													disabled: w,
													className: `px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs font-medium text-slate-200 flex items-center gap-1.5 cursor-pointer`,
													children: [J.jsx(ya, { className: `w-3.5 h-3.5` }), `Takeback`]
												}),
												J.jsxs(`button`, {
													type: `button`,
													onClick: () => p((e) => e === `w` ? `b` : `w`),
													className: `px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 flex items-center gap-1.5 cursor-pointer`,
													children: [J.jsx(bi, { className: `w-3.5 h-3.5` }), `Flip Board`]
												}),
												J.jsxs(`button`, {
													type: `button`,
													onClick: () => setConfirmAction(`draw`),
													className: `px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 flex items-center gap-1.5 cursor-pointer`,
													children: [J.jsx(hr, { className: `w-3.5 h-3.5` }), `Offer Draw`]
												}),
												N.length > 0 && J.jsxs(`button`, {
													type: `button`,
													onClick: () => setConfirmAction(`resign`),
													className: `px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-red-900/60 text-xs font-semibold text-red-300 flex items-center gap-1.5 cursor-pointer`,
													children: [J.jsx(ir, { className: `w-3.5 h-3.5` }), `Resign`]
												})
											]
										}) : o === `play` && I ? J.jsxs(`div`, {
											className: `flex flex-wrap items-center gap-2`,
											children: [
												J.jsxs(`button`, {
													type: `button`,
													onClick: () => { dn(); s("play-setup"); },
													className: `px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer`,
													children: [J.jsx(fi, { className: `w-3.5 h-3.5` }), `New Game`]
												}),
												J.jsxs(`button`, {
													type: `button`,
													onClick: () => { dn(); tn(c, S === `w` ? `b` : `w`); },
													className: `px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer`,
													children: [J.jsx(bi, { className: `w-3.5 h-3.5` }), `Rematch`]
												}),
												N.length > 0 && J.jsxs(`button`, {
													type: `button`,
													onClick: () => fn(),
													className: `px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-emerald-300 flex items-center gap-1.5 cursor-pointer`,
													children: [J.jsx(er, { className: `w-3.5 h-3.5` }), `Review Game`]
												}),
												J.jsx(`button`, {
													type: `button`,
													onClick: () => te(A),
													className: `px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-300 cursor-pointer ml-auto`,
													children: `Close`
												})
											]
										}) : J.jsxs(`div`, {
											className: `flex flex-wrap items-center gap-2`,
											children: [
												J.jsxs(`button`, {
													onClick: () => setConfirmAction(`reset-board`),
													className: `px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer`,
													children: [J.jsx(fi, { className: `w-3.5 h-3.5` }), `Reset Board`]
												}),
												J.jsxs(`label`, {
													className: `flex items-center gap-1.5 text-[11px] text-slate-400 ml-auto cursor-pointer`,
													children: [
														J.jsx(`input`, {
															type: `checkbox`,
															checked: me,
															onChange: (e) => he(e.target.checked),
															className: `accent-sky-500`
														}),
														`Engine `,
														me ? `On` : `Off`
													]
												})
											]
										})
									]
								}),
								missingPositionId && o === `analysis` && J.jsxs(`div`, {
									role: `alert`,
									className: `bg-amber-500/15 border border-amber-500/40 rounded-xl p-3.5 flex flex-col gap-2.5 text-xs`,
									children: [
										J.jsxs(`div`, {
											className: `flex flex-col gap-1`,
											children: [
												J.jsx(`strong`, { className: `text-amber-200 text-sm`, children: `Shared position not found or expired` }),
												J.jsxs(`p`, {
													className: `text-slate-300 leading-relaxed`,
													children: [
														`Position `,
														J.jsx(`span`, { className: `font-mono font-bold text-white`, children: missingPositionId }),
														` could not be found in this browser’s local storage. It may have been cleared, expired, or created on another device.`
													]
												})
											]
										}),
										J.jsxs(`div`, {
											className: `flex flex-wrap items-center gap-2`,
											children: [
												J.jsx(`button`, {
													type: `button`,
													onClick: () => {
														setMissingPositionId(null);
														const url = new URL(window.location.href);
														url.searchParams.delete("position");
														window.history.replaceState({ screen: "image-analysis" }, "", pathForScreen("image-analysis") + url.search + url.hash);
														s("image-analysis");
													},
													className: `px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer`,
													children: `Analyse from Image`
												}),
												J.jsx(`button`, {
													type: `button`,
													onClick: () => {
														setMissingPositionId(null);
														const url = new URL(window.location.href);
														url.searchParams.delete("position");
														window.history.replaceState({ screen: "play-setup" }, "", pathForScreen("play-setup") + url.search + url.hash);
														s("play-setup");
													},
													className: `px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold cursor-pointer`,
													children: `Return Home`
												})
											]
										})
									]
								}),
								nt && o === `analysis` && J.jsxs(`div`, {
									className: `bg-sky-500/15 border border-sky-500/35 rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs`,
									children: [J.jsxs(`div`, {
										className: `text-sky-200`,
										children: [
											`Position `,
											J.jsx(`span`, {
												className: `font-mono font-bold`,
												children: nt.position_id
											}),
											` `,
											`(`,
											nt.side_to_move,
											` to move)`
										]
									}), J.jsxs(`div`, {
										className: `flex items-center gap-1.5`,
										children: [J.jsx(`button`, {
											onClick: () => {
												navigator.clipboard.writeText(nl(nt.position_id)).then(() => {
													at(!0), setTimeout(() => at(!1), 1800);
												}).catch(() => {
													showToast(`Could not copy link. Copy it from the address bar.`, `warning`);
												});
											},
											className: `px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-semibold cursor-pointer`,
											children: it ? `Copied!` : `Copy Share Link`
										}), J.jsx(`button`, {
											onClick: () => {
												le([]), de(0), F(null);
											},
											className: `px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold cursor-pointer`,
											children: `Reset Position`
										})]
									})]
								}),
								P && J.jsxs(`div`, {
									className: `bg-amber-500/15 border border-amber-500/35 rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs`,
									children: [J.jsxs(`div`, {
										className: `flex items-center gap-2 text-amber-200`,
										children: [J.jsx(q, { className: `w-4 h-4 text-amber-400 shrink-0` }), J.jsxs(`span`, { children: [
											`Exploring variation from ply `,
											P.branchPly,
											` (original game preserved)`
										] })]
									}), J.jsx(`button`, {
										onClick: () => {
											de(P.branchPly), F(null);
										},
										className: `px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[11px] shrink-0 cursor-pointer`,
										children: `Return to Mainline`
									})]
								}),
								J.jsxs(`div`, {
									className: `${mobileDrawer === `options` ? `hidden lg:flex` : `flex`} bg-slate-900/80 border border-white/10 rounded-xl p-3 flex-col gap-2`,
									children: [J.jsxs(`div`, {
										className: `flex items-center justify-between gap-2`,
										children: [J.jsxs(`div`, {
											className: `flex items-center gap-1.5 min-w-0`,
											children: [J.jsx(vt, { className: `w-3.5 h-3.5 text-amber-400 shrink-0` }), J.jsxs(`span`, {
												className: `text-xs font-semibold text-slate-200 truncate`,
												children: [Tt.eco === `A00` ? `` : `${Tt.eco}: `, Tt.name]
											})]
										}), J.jsxs(`div`, {
											className: `flex items-center gap-1 shrink-0`,
											children: [
												J.jsx(`button`, {
													type: `button`,
													"aria-label": `Start position`,
													onClick: () => P ? F({
														...P,
														viewPly: 0
													}) : de(0),
													disabled: bt === 0,
													className: `p-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-35 cursor-pointer`,
													children: J.jsx(K, { className: `w-3.5 h-3.5`, "aria-hidden": `true` })
												}),
												J.jsx(`button`, {
													type: `button`,
													"aria-label": `Previous move`,
													onClick: () => P ? F({
														...P,
														viewPly: Math.max(0, P.viewPly - 1)
													}) : de((e) => Math.max(0, e - 1)),
													disabled: bt === 0,
													className: `p-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-35 cursor-pointer`,
													children: J.jsx(nn, { className: `w-3.5 h-3.5`, "aria-hidden": `true` })
												}),
												J.jsx(`button`, {
													type: `button`,
													"aria-label": `Next move`,
													onClick: () => P ? F({
														...P,
														viewPly: Math.min(P.moves.length, P.viewPly + 1)
													}) : de((e) => Math.min(N.length, e + 1)),
													disabled: bt === U.length,
													className: `p-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-35 cursor-pointer`,
													children: J.jsx(an, { className: `w-3.5 h-3.5`, "aria-hidden": `true` })
												}),
												J.jsx(`button`, {
													type: `button`,
													"aria-label": `Latest move`,
													onClick: () => P ? F({
														...P,
														viewPly: P.moves.length
													}) : de(N.length),
													disabled: bt === U.length,
													className: `p-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-35 cursor-pointer`,
													children: J.jsx(en, { className: `w-3.5 h-3.5`, "aria-hidden": `true` })
												})
											]
										})]
									}), J.jsx(`div`, {
										className: `max-h-40 overflow-y-auto bg-slate-950/60 rounded-lg border border-white/5 p-2 text-xs font-mono`,
										children: U.length === 0 ? J.jsx(`div`, {
											className: `text-slate-500 text-center py-3 font-sans`,
											children: `Make a move on the board to start.`
										}) : J.jsx(`div`, {
											className: `grid grid-cols-[2.2rem_1fr_1fr] gap-y-1`,
											children: Array.from({ length: Math.ceil(U.length / 2) }).map((e, t) => {
												let n = U[t * 2], r = U[t * 2 + 1], i = P ? void 0 : Te?.moves[t * 2]?.moveClassification, a = P ? void 0 : Te?.moves[t * 2 + 1]?.moveClassification, o = (e, t) => {
													let n = t ? od[t] : null;
													return J.jsxs(`button`, {
														onClick: () => P ? F({
															...P,
															viewPly: e.ply
														}) : de(e.ply),
														className: `fw-move-cell text-left px-1.5 py-0.5 rounded cursor-pointer flex items-center justify-between gap-1 ${bt === e.ply ? `bg-sky-600/40 text-white font-bold` : `hover:bg-slate-800 text-slate-200`}`,
														children: [J.jsx(`span`, { children: e.san }), n && J.jsx(`span`, {
															className: `text-[10px] font-extrabold ${n.color}`,
															children: n.badge
														})]
													});
												};
												return J.jsxs(v.Fragment, { children: [
													J.jsxs(`span`, {
														className: `text-slate-500 py-0.5`,
														children: [t + 1, `.`]
													}),
													o(n, i),
													r ? o(r, a) : J.jsx(`span`, {})
												] }, t);
											})
										})
									})]
								}),
								o !== `play` && mobileDrawer !== `options` && J.jsx(`div`, {
									id: o === `review` ? `fw-review-panel` : undefined,
									className: o === `review` ? `order-first scroll-mt-16` : ``,
									children: J.jsx(ld, {
									summary: Te,
									isAnalyzingGame: ct,
									analysisProgress: ut,
									currentPly: bt,
									totalPlies: N.length,
									engineLines: ve,
									isEngineThinking: xe,
									enginePaused: ge,
									engineConfig: V.engineConfig,
									explanationLevel: V.explanationLevel,
									pgn: un,
									fen: G,
									onRunFullReview: (overrideConfig) => fn(undefined, undefined, undefined, undefined, overrideConfig),
									onSelectPly: (e) => {
										F(null), setBestLineArrow(null), de(e);
									},
									onImportPgnOrFen: mn,
									onToggleEnginePaused: () => _e((e) => !e),
									onSaveGame: () => { dn(); showToast(`Game saved to library.`); },
									onOpenReport: () => s(`report`),
									isVariation: Boolean(P),
									onReturnToMainline: () => { if (P) { de(P.branchPly); F(null); } },
									onFlipBoard: () => p((cur) => cur === `w` ? `b` : `w`),
									playerPerspective: oe.white === e.displayName ? `w` : oe.black === e.displayName ? `b` : `neutral`,
									result: oe.result,
									onShowBestLine: (uci) => {
										setBestLineArrow(uci && uci.length >= 4 ? { from: uci.slice(0, 2), to: uci.slice(2, 4) } : null);
									},
									onClearBestLine: () => setBestLineArrow(null),
									onRetryMistake: (e) => {
										tt(e || null), s(`training`);
									},
									onApplyEngineMove: (e) => {
										e.length >= 4 && on(e.slice(0, 2), e.slice(2, 4), e.length > 4 ? e[4] : void 0);
									}
									})
								})
							]
						})]
					}),
					o === "about" && J.jsx(AboutUsPage, { onBack: () => safeNav("play-setup") }),
					o === "privacy" && J.jsx(PrivacyPolicyPage, { onBack: () => safeNav("play-setup") }),
					o === "not-found" && J.jsxs("div", {
						className: "flex-1 flex items-center justify-center p-6",
						children: [
							J.jsxs("section", {
								"aria-labelledby": "not-found-title",
								className: "w-full max-w-md bg-slate-900 border border-white/10 rounded-2xl p-6 sm:p-8 shadow-xl text-center flex flex-col items-center gap-4",
								children: [
									J.jsx("span", {
										className: "text-xs font-bold uppercase tracking-widest text-[var(--accent)]",
										children: "404 · Page Not Found"
									}),
									J.jsx("h1", {
										id: "not-found-title",
										className: "text-2xl font-bold text-white m-0",
										children: "We couldn’t find that page"
									}),
									J.jsxs("p", {
										className: "text-sm text-slate-300 m-0 break-all",
										children: [
											"No route matches ",
											J.jsx("code", {
												className: "font-mono text-xs px-1.5 py-0.5 rounded bg-slate-950 border border-white/10 text-white",
												children: typeof window !== "undefined" ? window.location.pathname : ""
											}),
											"."
										]
									}),
									J.jsxs("div", {
										className: "flex flex-wrap justify-center gap-2 pt-1 w-full",
										children: [
											J.jsx("button", {
												type: "button",
												onClick: () => safeNav("play-setup"),
												className: "min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold cursor-pointer",
												children: "Go to Play"
											}),
											J.jsx("button", {
												type: "button",
												onClick: () => safeNav("analyse"),
												className: "min-h-[44px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-slate-100 text-sm font-semibold cursor-pointer",
												children: "Analyse a Game"
											})
										]
									})
								]
							})
						]
					}),
					] }),
					!u && J.jsxs("footer", {
						className: `hidden lg:flex mt-auto border-t border-[var(--line)] bg-[var(--surface-inset)] px-6 py-3.5 flex-wrap items-center justify-between gap-3 text-xs text-slate-400`,
						children: [
							J.jsx("span", { children: `© ${new Date().getFullYear()} Forkwise — Chess Analysis & Improvement` }),
							J.jsx("nav", {
								"aria-label": "Secondary navigation",
								className: "flex items-center gap-4",
								children: FOOTER_SECONDARY_NAV.map(({ id, label }) => {
									const active = isRouteActive(o, id, "exact");
									return J.jsx("button", {
										type: "button",
										onClick: () => safeNav(id),
										"aria-current": active ? "page" : undefined,
										className: `transition cursor-pointer ${active ? "text-emerald-400 font-semibold" : "hover:text-white"}`,
										children: label
									}, id);
								})
							})
						]
					})
				]
			}),
			!u && showMobileDrawer && J.jsx(`div`, {
				"aria-hidden": `true`,
				onClick: () => setMobileDrawer(null),
				className: `lg:hidden fixed inset-0 bg-black/55 z-40`
			}),
			!u && Et && J.jsxs(`nav`, {
				"aria-label": `Board actions`,
				className: `mobile-bottom-nav lg:hidden fixed bottom-0 left-0 right-0 bg-slate-950 border-t border-white/10 flex items-center z-50`,
				children: [
					J.jsxs(`button`, {
						"aria-expanded": mobileDrawer === `options`,
						onClick: () => setMobileDrawer((d) => d === `options` ? null : `options`),
						className: dr(mobileDrawer === `options`),
						children: [J.jsx(Menu, { className: `w-5 h-5`, "aria-hidden": `true` }), `Menu`]
					}, `b-menu`),
					J.jsxs(`button`, {
						onPointerDown: () => startHold(() => P ? F((cur) => cur ? { ...cur, viewPly: Math.max(0, cur.viewPly - 1) } : null) : de((e) => Math.max(0, e - 1))),
						onPointerUp: stopHold,
						onPointerLeave: stopHold,
						onPointerCancel: stopHold,
						disabled: bt === 0,
						className: dr(!1),
						children: [J.jsx(nn, { className: `w-5 h-5` }), `Prev`]
					}, `b-prev`),
					J.jsxs(`button`, {
						onClick: ln,
						disabled: (o === `play` && (!!I || hintsRemaining <= 0)) || w,
						className: dr(!1),
						title: hintLimit === 0 ? `No hints vs Advanced bot` : hintLimit !== Infinity ? `${hintsRemaining}/${hintLimit} hints remaining` : `Show best move`,
						children: [J.jsx(Cr, { className: `w-5 h-5`, "aria-hidden": `true` }), hintLimit !== Infinity ? `Best ${hintsRemaining}/${hintLimit}` : `Best`]
					}, `b-best`),
					J.jsxs(`button`, {
						onPointerDown: () => startHold(() => P ? F((cur) => cur ? { ...cur, viewPly: Math.min(cur.moves.length, cur.viewPly + 1) } : null) : de((e) => Math.min(N.length, e + 1))),
						onPointerUp: stopHold,
						onPointerLeave: stopHold,
						onPointerCancel: stopHold,
						disabled: bt === U.length,
						className: dr(!1),
						children: [J.jsx(an, { className: `w-5 h-5` }), `Next`]
					}, `b-next`),
					J.jsxs(`button`, {
						onClick: () => {
							if (o === `play`) {
								if (N.length > 0 && !Te && !ct) fn();
								else { l(`analysis`); s(`review`); }
							} else if (o === `review`) {
								setMobileDrawer(null);
								if (N.length > 0 && !Te && !ct) fn();
								else document.getElementById(`fw-review-panel`)?.scrollIntoView({ behavior: `smooth`, block: `start` });
							} else {
								if (N.length > 0 && !Te && !ct) fn();
								setMobileDrawer(`review`);
							}
						},
						className: dr(o === `review` || mobileDrawer === `review`),
						children: [J.jsx(er, { className: `w-5 h-5` }), `Analyse`]
					}, `b-analyse`)
				]
			}),
			!u && !Et && J.jsx(`nav`, {
				"aria-label": `Mobile navigation`,
				className: `mobile-bottom-nav lg:hidden fixed bottom-0 left-0 right-0 bg-slate-950 border-t border-white/10 flex items-center z-30`,
				children: MOBILE_BOTTOM_NAV.map(({ id, label }) => {
					const Icon = id === "analyse" ? xt : id === "training" ? yn : id === "play-setup" ? fi : id === "library" ? cr : User;
					const active = isRouteActive(o, id, "mobile");
					return J.jsxs(`button`, {
						onClick: () => safeNav(id),
						"aria-current": active ? "page" : undefined,
						className: dr(active),
						children: [J.jsx(Icon, { className: `w-5 h-5` }), label]
					}, id);
				})
			}),
			o === `play` && I && endDialogReady && D !== A && J.jsx(rd, {
				reason: I,
				result: oe.result,
				mode: c,
				bot: g,
				humanColor: S,
				canReview: N.length > 0,
				onDismiss: () => te(A),
				onRematch: () => {
					dn(), tn(c, S === `w` ? `b` : `w`);
				},
				onNewGame: () => { dn(), s("play-setup"); },
				onReview: () => {
					fn();
				}
			}),
			(ct || analysisError) && J.jsx(`div`, {
				role: `dialog`,
				"aria-modal": `true`,
				"aria-labelledby": `analysis-progress-title`,
				className: `fixed inset-0 z-[80] bg-black/75 backdrop-blur-xs flex items-center justify-center p-4`,
				children: J.jsxs(`div`, {
					className: `w-full max-w-xs bg-slate-900 border border-white/15 rounded-2xl p-6 shadow-2xl flex flex-col items-center gap-3 text-center`,
					children: analysisError ? [
						J.jsx(pn, { className: `w-8 h-8 text-red-400`, "aria-hidden": `true` }, `err-icon`),
						J.jsx(`h3`, { id: `analysis-progress-title`, className: `text-base font-bold text-white`, children: `Analysis Stopped` }, `err-title`),
						J.jsx(`p`, { className: `text-xs text-slate-300 leading-relaxed`, children: analysisError }, `err-msg`),
						J.jsxs(`div`, {
							className: `flex items-center gap-2 mt-2 w-full`,
							children: [
								J.jsx(`button`, {
									type: `button`,
									onClick: () => setAnalysisError(null),
									className: `flex-1 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 cursor-pointer`,
									children: `Close`
								}),
								J.jsx(`button`, {
									type: `button`,
									onClick: () => { setAnalysisError(null); fn(); },
									className: `flex-1 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white cursor-pointer`,
									children: `Retry`
								})
							]
						}, `err-actions`)
					] : [
						J.jsx(pn, { className: `w-8 h-8 text-emerald-400 animate-pulse`, "aria-hidden": `true` }, `prog-icon`),
						J.jsx(`h3`, { id: `analysis-progress-title`, className: `text-base font-bold text-white`, children: `Analysing Game…` }, `prog-title`),
						J.jsxs(`p`, {
							className: `text-xs text-slate-300 font-mono`,
							children: [`Position ${ut.done} / ${ut.total}`]
						}, `prog-pos`),
						J.jsx(`div`, {
							role: `progressbar`,
							"aria-label": `Analysis progress`,
							"aria-valuemin": 0,
							"aria-valuemax": 100,
							"aria-valuenow": ut.total > 0 ? Math.min(100, Math.round((ut.done / ut.total) * 100)) : 0,
							className: `w-full h-2 bg-slate-800 rounded-full overflow-hidden mt-1`,
							children: J.jsx(`div`, {
								className: `h-full bg-emerald-500 transition-all duration-200`,
								style: { width: `${ut.total > 0 ? Math.min(100, Math.round((ut.done / ut.total) * 100)) : 4}%` }
							})
						}, `prog-bar`),
						J.jsxs(`span`, {
							className: `text-[11px] font-bold text-emerald-300 tabular-nums`,
							children: [`${ut.total > 0 ? Math.round((ut.done / ut.total) * 100) : 0}%`]
						}, `prog-pct`),
						analysisStalled && J.jsx(`p`, {
							className: `text-[11px] text-slate-400 leading-snug`,
							children: `Engine is still initializing. You can wait or cancel below and try again.`
						}, `prog-stall`),
						J.jsx(`button`, {
							type: `button`,
							onClick: cancelAnalysis,
							className: `mt-2 w-full px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/15 text-xs font-semibold text-slate-200 cursor-pointer`,
							children: `Cancel Analysis`
						}, `prog-cancel`)
					]
				})
			}),
			J.jsx(ConfirmDialog, {
				open: Boolean(pendingNav),
				title: `Abandon current game?`,
				description: `A match is currently in progress. Leaving this page will abandon your game.`,
				confirmLabel: `Abandon Game`,
				cancelLabel: `Keep Playing`,
				variant: `destructive`,
				onCancel: () => setPendingNav(null),
				onConfirm: () => {
					const dest = pendingNav;
					setPendingNav(null);
					if (dest === "analysis") l("analysis");
					if (dest) s(dest);
				}
			}),
			J.jsx(ConfirmDialog, {
				open: confirmAction !== null,
				title: confirmAction === "resign" ? `Resign this game?` : confirmAction === "draw" ? `End game as a draw?` : `Reset board?`,
				description: confirmAction === "resign"
					? `Your opponent will be awarded the win.`
					: confirmAction === "draw"
					? `The current game will end by agreement as a draw (1/2-1/2).`
					: `This will clear the current moves and reset the board to the starting position.`,
				confirmLabel: confirmAction === "resign" ? `Resign` : confirmAction === "draw" ? `End as Draw` : `Reset Board`,
				cancelLabel: `Cancel`,
				variant: confirmAction === "resign" || confirmAction === "reset-board" ? `destructive` : `default`,
				onCancel: () => setConfirmAction(null),
				onConfirm: () => {
					const action = confirmAction;
					setConfirmAction(null);
					if (action === "resign") {
						let winner = (c === `ai` ? S : Ct.turn()) === `w` ? `b` : `w`;
						L(`${winner === `w` ? `White` : `Black`} wins by resignation`);
						se((t) => ({ ...t, result: winner === `w` ? `1-0` : `0-1` }));
						xd.playGameEnd(!1);
					} else if (action === "draw") {
						L(`Draw by Agreement`);
						se((e) => ({ ...e, result: `1/2-1/2` }));
						xd.playGameEnd(!1);
					} else if (action === "reset-board") {
						tn("analysis");
						showToast("Board reset to starting position.");
					}
				}
			}),
			settingsOpen && J.jsx("div", {
				className: "fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-6",
				onClick: (ev) => { if (ev.target === ev.currentTarget) setSettingsOpen(!1); },
				children: J.jsxs("div", {
					role: "dialog",
					"aria-modal": "true",
					"aria-labelledby": "settings-modal-title",
					className: "relative w-full max-w-2xl max-h-[90dvh] flex flex-col rounded-2xl border overflow-hidden shadow-2xl",
					style: { backgroundColor: "var(--page)", borderColor: "var(--line)" },
					children: [
						J.jsxs("div", {
							className: "flex items-center justify-between gap-3 px-4 py-3 border-b shrink-0",
							style: { backgroundColor: "var(--surface)", borderColor: "var(--line)" },
							children: [
								J.jsx("h2", {
									id: "settings-modal-title",
									className: "text-base font-bold",
									style: { color: "var(--text)" },
									children: "Settings"
								}),
								J.jsx("button", {
									type: "button",
									onClick: () => setSettingsOpen(!1),
									"aria-label": "Close settings",
									className: "fw-compact-btn w-8 h-8 flex items-center justify-center rounded-lg border text-sm font-bold cursor-pointer transition",
									style: { backgroundColor: "var(--surface-inset)", borderColor: "var(--line)", color: "var(--text)" },
									children: "✕"
								})
							]
						}),
						J.jsx("div", {
							className: "flex-1 overflow-y-auto",
							children: J.jsx(v.Suspense, {
								fallback: ROUTE_FALLBACK,
								children: J.jsx(bd, {
									preferences: V,
									onUpdatePreferences: _t,
									onNavigate: (dest) => { setSettingsOpen(!1); safeNav(dest); }
								})
							})
						})
					]
				})
			}),
			J.jsx(Toast, { toast, onDismiss: () => setToast(null) }),
			i && J.jsx(pu, {
				onClose: () => a(!1),
				onSuccess: yt,
				onContinueGuest: () => {
					let e = tu();
					ou(e.id), yt(e);
				}
			})
		]
	});
}

export default App;
