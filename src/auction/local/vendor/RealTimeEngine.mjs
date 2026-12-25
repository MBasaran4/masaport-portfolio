// Tobias Bleckert, MIT (see LICENSE). MasaPort adaptation of 265cbb964ce3013edb0a15e7c67a9d36b8724250
import { attackPositions, defencePositions, midfieldPositions, Position, } from './Position.mjs';
const defaultTactics = {
    formation: '',
    style: 'balanced',
    press: 50,
    width: 55,
    tempo: 50,
    mentality: 'balanced',
    defensiveLine: 50,
    compactness: 50,
    focus: 'balanced',
};
const tacticalStylePresets = {
    balanced: {
        press: 50,
        width: 55,
        tempo: 50,
        mentality: 'balanced',
        defensiveLine: 50,
        compactness: 50,
        focus: 'balanced',
    },
    possession: {
        press: 56,
        width: 54,
        tempo: 42,
        mentality: 'balanced',
        defensiveLine: 56,
        compactness: 58,
        focus: 'central',
    },
    direct: {
        press: 46,
        width: 52,
        tempo: 72,
        mentality: 'balanced',
        defensiveLine: 48,
        compactness: 46,
        focus: 'balanced',
    },
    counter: {
        press: 38,
        width: 48,
        tempo: 62,
        mentality: 'defensive',
        defensiveLine: 38,
        compactness: 60,
        focus: 'central',
    },
    low_block: {
        press: 28,
        width: 42,
        tempo: 36,
        mentality: 'defensive',
        defensiveLine: 28,
        compactness: 76,
        focus: 'central',
    },
    high_press: {
        press: 82,
        width: 58,
        tempo: 68,
        mentality: 'attacking',
        defensiveLine: 72,
        compactness: 46,
        focus: 'balanced',
    },
};
const defaultReferee = {
    strictness: 52,
    advantagePatience: 45,
    penaltyThreshold: 55,
    bookingThreshold: 55,
};
const maximumSubstitutions = 5;
const maximumSubstitutionOpportunities = 3;
export default class RealTimeEngine {
    tickSeconds;
    matchLengthSeconds;
    homeTeam;
    awayTeam;
    state;
    events = [];
    snapshots = [];
    gameStarted = false;
    random;
    startedWithBallSide = null;
    baseTactics;
    nextPhaseAfterSnapshot = null;
    clearRestartAfterSnapshot = false;
    nextPossessionId = 1;
    looseBallOffsideLineage = null;
    constructor(homeTeam, awayTeam, options = {}) {
        this.pitch = options.rules;
        for (const team of [homeTeam, awayTeam]) {
            if (team.players.length !== this.pitch.players)
                throw Error('Invalid team size');
        }
        this.homeTeam = homeTeam;
        this.awayTeam = awayTeam;
        this.tickSeconds = options.tickSeconds || 0.25;
        this.matchLengthSeconds = options.matchLengthSeconds || 90 * 60;
        this.random = options.random || Math.random;
        const homeTactics = this.tacticsFromOptions(options.homeTactics);
        const awayTactics = this.tacticsFromOptions(options.awayTactics);
        this.baseTactics = {
            home: { ...homeTactics },
            away: { ...awayTactics },
        };
        const homePlayers = this.createPlayers(homeTeam, 'home', homeTactics, homeTeam.players);
        const awayPlayers = this.createPlayers(awayTeam, 'away', awayTactics, awayTeam.players);
        const players = [
            ...homePlayers,
            ...awayPlayers,
        ];
        this.state = {
            time: 0,
            period: 1,
            phase: 'kickoff',
            ball: {
                x: this.pitch.length / 2,
                y: this.pitch.width / 2,
                velocity: { x: 0, y: 0 },
                owner: null,
                lastTouchSide: null,
                lastTouchPlayerId: null,
            },
            players,
            tactics: {
                home: homeTactics,
                away: awayTactics,
            },
            referee: this.refereeFromOptions(options.referee),
            score: {
                home: 0,
                away: 0,
            },
            activeBallAction: null,
            secondBall: null,
            restart: null,
            possession: this.emptyPossessionContext(),
            addedTime: {
                firstHalf: 0,
                secondHalf: 0,
            },
            bench: {
                home: [],
                away: [],
            },
            substitutionsUsed: {
                home: 0,
                away: 0,
            },
            substitutionOpportunitiesUsed: {
                home: 0,
                away: 0,
            },
        };
    }
    start() {
        if (this.gameStarted) {
            return this.snapshot([]);
        }
        this.gameStarted = true;
        this.updateTacticalTargetPositions();
        this.state.players.forEach((player) => {
            player.x = player.target.x;
            player.y = player.target.y;
        });
        const kickoffSide = this.random() > 0.5 ? 'home' : 'away';
        this.startedWithBallSide = kickoffSide;
        this.resetForKickoff(kickoffSide);
        const events = [
            this.createEvent('match_start'),
            this.createEvent('kickoff', this.state.ball.owner || undefined),
        ];
        this.nextPhaseAfterSnapshot = 'open_play';
        const snapshot = this.commitSnapshot(events).snapshot;
        return snapshot;
    }
    simulate(untilSeconds = this.matchLengthSeconds) {
        if (!this.gameStarted) {
            this.start();
        }
        const runToFullTime = untilSeconds >= this.matchLengthSeconds;
        while (this.state.period !== 'ended'
            && (runToFullTime || this.state.time < untilSeconds)) {
            this.tick();
        }
        return this.snapshots;
    }
    applyTacticalChange(side, changes, reason = 'manager_tactical_change') {
        if (changes.formation !== undefined) this.parseFormation(changes.formation);
        const updatedTactics = this.tacticsFromOptions({
            ...this.baseTactics[side],
            ...changes,
        });
        const player = this.closestPlayerTo(side, this.state.ball) || undefined;
        this.baseTactics[side] = updatedTactics;
        this.state.tactics[side] = updatedTactics;
        this.updateTacticalTargetPositions();
        const event = this.createEvent('tactical_change', player, undefined, reason);
        this.events.push(event);
        return event;
    }
    applyRoleChange(playerId, role, reason = 'manager_role_change') {
        const player = this.playerById(playerId);
        if (!player) {
            return null;
        }
        player.role = role;
        this.updateTacticalTargetPositions();
        const event = this.createEvent('role_change', player, undefined, reason);
        this.events.push(event);
        return event;
    }
    tick() {
        if (!this.gameStarted) {
            this.start();
        }
        if (this.state.period === 'ended') {
            const snapshot = this.snapshot([]);
            return { state: this.state, events: [], snapshot };
        }
        this.state.time = this.roundTime(this.state.time + this.tickSeconds);
        const timeEvents = this.handleTimeBoundaries();
        if (timeEvents.length) {
            return this.commitSnapshot(timeEvents);
        }
        if (this.state.phase !== 'open_play') {
            return this.commitSnapshot(this.resolvePhaseAction());
        }
        this.updateTacticalState();
        this.updateTacticalTargetPositions();
        this.decidePlayerIntents();
        const events = [
            ...this.resolveBallAction(),
        ];
        this.movePlayersAndBall();
        events.push(...this.detectEvents());
        if (this.state.phase === 'open_play' && !events.some((event) => event.type === 'substitution')) {
            events.push(...this.detectSubstitutionEvents());
        }
        return this.commitSnapshot(events);
    }
    commitSnapshot(events) {
        // No invented substitutes, winner or score when a team cannot continue.
        if (events.some(e => e.type === 'red_card') &&
            ['home','away'].some(side => this.playersForSide(side).length < this.pitch.minimum)) {
            this.state.period = 'ended';
            this.state.phase = 'abandoned';
            this.state.restart = null;
            this.state.activeBallAction = null;
            this.state.ball.owner = null;
            this.state.ball.velocity = {x: 0, y: 0};
            this.nextPhaseAfterSnapshot = null;
            events.push(this.createEvent('abandoned', undefined, undefined, 'insufficient_players'));
        }
        this.events.push(...events);
        this.registerAddedTime(events);
        const snapshot = this.snapshot(events);
        this.snapshots.push(snapshot);
        if (this.nextPhaseAfterSnapshot) {
            this.state.phase = this.nextPhaseAfterSnapshot;
            this.nextPhaseAfterSnapshot = null;
        }
        if (this.clearRestartAfterSnapshot) {
            this.state.restart = null;
            this.clearRestartAfterSnapshot = false;
        }
        return { state: this.state, events, snapshot };
    }
    registerAddedTime(events) {
        const addedSeconds = events.reduce((total, event) => {
            if (event.type === 'goal') {
                return total + 25;
            }
            if (event.type === 'injury') {
                return total + 35;
            }
            if (event.type === 'substitution') {
                return total + 20;
            }
            if (['yellow_card', 'red_card', 'penalty'].includes(event.type)) {
                return total + 10;
            }
            return total;
        }, 0);
        if (!addedSeconds || this.state.period === 'ended') {
            return;
        }
        if (this.state.period === 1) {
            this.state.addedTime.firstHalf += addedSeconds;
            return;
        }
        this.state.addedTime.secondHalf += addedSeconds;
    }
    tacticsFromOptions(options) {
        const style = options?.style || defaultTactics.style;
        const preset = tacticalStylePresets[style];
        return {
            ...defaultTactics,
            ...preset,
            ...options,
            style,
            press: this.clamp(options?.press ?? preset.press, 0, 100),
            width: this.clamp(options?.width ?? preset.width, 0, 100),
            tempo: this.clamp(options?.tempo ?? preset.tempo, 0, 100),
            defensiveLine: this.clamp(options?.defensiveLine ?? preset.defensiveLine, 0, 100),
            compactness: this.clamp(options?.compactness ?? preset.compactness, 0, 100),
        };
    }
    refereeFromOptions(options) {
        return {
            ...defaultReferee,
            ...options,
            strictness: this.clamp(options?.strictness ?? defaultReferee.strictness, 0, 100),
            advantagePatience: this.clamp(options?.advantagePatience ?? defaultReferee.advantagePatience, 0, 100),
            penaltyThreshold: this.clamp(options?.penaltyThreshold ?? defaultReferee.penaltyThreshold, 0, 100),
            bookingThreshold: this.clamp(options?.bookingThreshold ?? defaultReferee.bookingThreshold, 0, 100),
        };
    }
    emptyPossessionContext() {
        return {
            id: 0,
            teamSide: null,
            startTime: 0,
            startPhase: 'kickoff',
            passCount: 0,
            lastPassRoute: null,
            lastSuccessfulPassRoute: null,
            lastProgressionZone: null,
            finalThirdEntries: 0,
            wideEntries: 0,
            boxEntries: 0,
            secondBallRecoveries: 0,
            setPieceOrigin: null,
            activeAttackPattern: 'none',
            currentFieldZones: [],
            lastRecoveryType: null,
        };
    }
    startPossession(side, startPhase, setPieceOrigin = null) {
        const currentFieldZones = this.fieldZonesFor(side, this.state.ball);
        this.state.possession = {
            id: this.nextPossessionId,
            teamSide: side,
            startTime: this.state.time,
            startPhase,
            passCount: 0,
            lastPassRoute: null,
            lastSuccessfulPassRoute: null,
            lastProgressionZone: this.progressionZone(currentFieldZones),
            finalThirdEntries: currentFieldZones.includes('final_third') ? 1 : 0,
            wideEntries: this.hasWideZone(currentFieldZones) ? 1 : 0,
            boxEntries: currentFieldZones.includes('box') ? 1 : 0,
            secondBallRecoveries: 0,
            setPieceOrigin,
            activeAttackPattern: setPieceOrigin ? 'set_piece' : this.attackPatternFromZones(currentFieldZones),
            currentFieldZones,
            lastRecoveryType: null,
        };
        this.nextPossessionId += 1;
    }
    possessionSnapshot() {
        return {
            ...this.state.possession,
            currentFieldZones: [...this.state.possession.currentFieldZones],
        };
    }
    recordPossessionPosition(side, point) {
        if (this.state.possession.teamSide !== side) {
            return;
        }
        const zones = this.fieldZonesFor(side, point);
        const previousZones = this.state.possession.currentFieldZones;
        if (!previousZones.includes('final_third') && zones.includes('final_third')) {
            this.state.possession.finalThirdEntries += 1;
        }
        if (!this.hasWideZone(previousZones) && this.hasWideZone(zones)) {
            this.state.possession.wideEntries += 1;
        }
        if (!previousZones.includes('box') && zones.includes('box')) {
            this.state.possession.boxEntries += 1;
        }
        this.state.possession.currentFieldZones = zones;
        this.state.possession.lastProgressionZone = this.progressionZone(zones);
        if (!this.routeLedAttackPattern(this.state.possession.activeAttackPattern)) {
            this.state.possession.activeAttackPattern = this.attackPatternFromZones(zones);
        }
    }
    recordPassAttempt(route, target) {
        const possession = this.state.possession;
        if (!possession.teamSide) {
            return;
        }
        possession.passCount += 1;
        possession.lastPassRoute = route;
        possession.activeAttackPattern = this.attackPatternFromPassRoute(route);
        this.recordPossessionPosition(possession.teamSide, target);
    }
    recordSuccessfulPass(route, receiver) {
        if (this.state.possession.teamSide !== receiver.side) {
            return;
        }
        this.state.possession.lastSuccessfulPassRoute = route;
        this.state.possession.activeAttackPattern = this.attackPatternFromPassRoute(route);
        this.recordPossessionPosition(receiver.side, receiver);
    }
    recordSecondBallRecovery(source) {
        this.state.possession.secondBallRecoveries += 1;
        this.state.possession.lastRecoveryType = source;
        this.state.possession.activeAttackPattern = source;
    }
    createPlayers(team, side, tactics, sourcePlayers, idPrefix = 'starter') {
        const targets = this.formationTargetsForRoles(sourcePlayers.map((player) => player.position), side, tactics, 1);
        return sourcePlayers.map((player, index) => {
            const target = targets[index];
            return {
                id: `${side}-${idPrefix}-${index}-${player.info.number}`,
                team,
                side,
                player,
                role: player.position,
                x: target.x,
                y: target.y,
                target: { ...target },
                stamina: 100,
                attributes: player.attributes,
                currentIntent: this.intent('hold_shape', { ...target }),
                actionCooldown: 0,
                foulsCommitted: 0,
                foulsSuffered: 0,
                yellowCards: 0,
                redCard: false,
                aggressionRisk: player.attributes.aggression / 20,
                tackleTimingRisk: this.clamp(1 - player.attributes.tackling / 20, 0, 1),
                injurySeverity: 'none',
                injuryPerformancePenalty: 0,
                onPitch: idPrefix === 'starter',
            };
        });
    }
    intent(type, target, options = {}) {
        return {
            type,
            target,
            targetPlayerId: options.targetPlayerId,
            duration: options.duration ?? 2,
            urgency: options.urgency ?? 0.5,
            tacticalRisk: options.tacticalRisk ?? 0.25,
        };
    }
    handleTimeBoundaries() {
        const halfTime = this.matchLengthSeconds / 2;
        const halfTimeWithAdded = halfTime + this.state.addedTime.firstHalf;
        const fullTimeWithAdded = this.matchLengthSeconds
            + this.state.addedTime.firstHalf
            + this.state.addedTime.secondHalf;
        if (this.state.period === 1 && this.state.time >= halfTimeWithAdded) {
            this.state.time = halfTimeWithAdded;
            this.state.period = 2;
            this.state.phase = 'half_time';
            this.resetForKickoff(this.startedSecondHalfSide());
            this.nextPhaseAfterSnapshot = 'open_play';
            return [
                this.createEvent('half_time'),
                this.createEvent('kickoff', this.state.ball.owner || undefined),
            ];
        }
        if (this.state.time >= fullTimeWithAdded) {
            this.state.time = fullTimeWithAdded;
            this.state.period = 'ended';
            this.state.phase = 'full_time';
            this.state.ball.owner = null;
            this.state.ball.velocity = { x: 0, y: 0 };
            this.state.activeBallAction = null;
            this.state.secondBall = null;
            this.state.restart = null;
            this.looseBallOffsideLineage = null;
            return [this.createEvent('full_time')];
        }
        return [];
    }
    startedSecondHalfSide() {
        if (!this.startedWithBallSide) {
            return 'away';
        }
        return this.oppositeSide(this.startedWithBallSide);
    }
    resetForKickoff(side) {
        this.resetPlayersToFormation();
        const player = this.closestPlayerTo(side, { x: this.pitch.length / 2, y: this.pitch.width / 2 });
        this.state.ball.x = this.pitch.length / 2;
        this.state.ball.y = this.pitch.width / 2;
        this.state.ball.velocity = { x: 0, y: 0 };
        this.state.ball.owner = player;
        this.state.activeBallAction = null;
        this.state.secondBall = null;
        this.looseBallOffsideLineage = null;
        if (player) {
            this.startPossession(side, 'kickoff');
            this.registerTouch(player);
        }
        if (player) {
            player.x = this.state.ball.x;
            player.y = this.state.ball.y;
            player.actionCooldown = 0.6;
        }
    }
    resolvePhaseAction() {
        if (!this.state.restart) {
            this.nextPhaseAfterSnapshot = 'open_play';
            return [];
        }
        if (this.state.restart.phase === 'throw_in') {
            return [this.executeThrowIn()];
        }
        if (this.state.restart.phase === 'corner') {
            return [this.executeCorner()];
        }
        if (this.state.restart.phase === 'goal_kick') {
            return [this.executeGoalKick()];
        }
        if (this.state.restart.phase === 'free_kick') {
            return [this.executeFreeKick()];
        }
        if (this.state.restart.phase === 'penalty') {
            return this.executePenalty();
        }
        this.nextPhaseAfterSnapshot = 'open_play';
        this.clearRestartAfterSnapshot = true;
        return [];
    }
    executeThrowIn() {
        const restart = this.state.restart;
        const taker = this.state.ball.owner || this.selectRestartTaker(restart);
        const target = this.selectThrowInTarget(restart.teamSide, taker);
        const targetPoint = target ? { x: target.x, y: target.y } : this.safeRestartTarget(restart.teamSide, restart.position, 12);
        const outcome = this.random() < 0.75 ? 'short_safe_throw' : 'throw_down_line';
        return this.playRestartPass('throw_in', taker, target, targetPoint, 18, outcome);
    }
    executeCorner() {
        const restart = this.state.restart;
        const taker = this.state.ball.owner || this.selectRestartTaker(restart);
        const options = ['near_post', 'far_post', 'penalty_spot', 'short_corner'];
        const outcome = options[Math.floor(this.random() * options.length)] || 'penalty_spot';
        const target = outcome === 'short_corner'
            ? this.selectThrowInTarget(restart.teamSide, taker)
            : this.selectBoxTarget(restart.teamSide, taker);
        const targetPoint = target ? { x: target.x, y: target.y } : this.cornerTargetPoint(restart.teamSide, outcome);
        const speed = outcome === 'short_corner' ? 16 : 28;
        return this.playRestartPass('corner', taker, target, targetPoint, speed, outcome);
    }
    executeGoalKick() {
        const restart = this.state.restart;
        const taker = this.state.ball.owner || this.selectRestartTaker(restart);
        const shortKick = this.random() < 0.55;
        const target = shortKick
            ? this.selectShortGoalKickTarget(restart.teamSide, taker)
            : this.selectLongGoalKickTarget(restart.teamSide, taker);
        const targetPoint = target ? { x: target.x, y: target.y } : this.safeRestartTarget(restart.teamSide, restart.position, shortKick ? 18 : 45);
        return this.playRestartPass('goal_kick', taker, target, targetPoint, shortKick ? 24 : 34, shortKick ? 'short_build_up' : 'long_kick');
    }
    executeFreeKick() {
        const restart = this.state.restart;
        const taker = this.state.ball.owner || this.selectRestartTaker(restart);
        const goal = this.goalCenterAgainst(restart.teamSide);
        const directShot = restart.freeKickKind !== 'indirect'
            && this.distance(restart.position, goal) < 28
            && this.random() < 0.45;
        if (directShot) {
            return this.playRestartShot('free_kick', taker, goal, 30, 'direct_free_kick');
        }
        const offsidePlayers = new Set(this.offsideCandidateIds(restart.teamSide, restart.position, 'free_kick', taker.id));
        const target = this.selectBoxTarget(restart.teamSide, taker, offsidePlayers)
            || this.selectThrowInTarget(restart.teamSide, taker, offsidePlayers);
        const targetPoint = target ? { x: target.x, y: target.y } : this.safeRestartTarget(restart.teamSide, restart.position, 22);
        return this.playRestartPass('free_kick', taker, target, targetPoint, 24, 'indirect_free_kick');
    }
    executePenalty() {
        const restart = this.state.restart;
        const taker = this.state.ball.owner || this.selectRestartTaker(restart);
        const goalkeeper = this.goalkeeperFor(this.oppositeSide(restart.teamSide));
        const takerQuality = (taker.attributes.penaltyTaking + taker.attributes.composure + taker.attributes.finishing) / 60;
        const saveQuality = goalkeeper
            ? (goalkeeper.attributes.reflexes + goalkeeper.attributes.oneOnOnes + goalkeeper.attributes.handling) / 60
            : 0.45;
        const goalChance = this.clamp(0.72 + takerQuality * 0.18 - saveQuality * 0.14, 0.58, 0.9);
        const roll = this.random();
        this.state.ball.velocity = { x: 0, y: 0 };
        this.state.activeBallAction = null;
        this.registerTouch(taker);
        this.nextPhaseAfterSnapshot = 'open_play';
        this.clearRestartAfterSnapshot = true;
        if (roll < goalChance) {
            this.state.score[restart.teamSide] += 1;
            const penaltyEvent = this.createEvent('penalty', taker, goalkeeper || undefined, 'goal', {
                chanceQuality: goalChance,
            });
            const goalEvent = this.createEvent('goal', taker, goalkeeper || undefined, 'penalty_goal', {
                chanceQuality: goalChance,
            });
            goalEvent.replayWindow = this.replayWindowForGoal();
            this.resetForKickoff(this.oppositeSide(restart.teamSide));
            this.state.phase = 'kickoff';
            this.nextPhaseAfterSnapshot = 'open_play';
            const kickoffEvent = this.createEvent('kickoff', this.state.ball.owner || undefined);
            return [penaltyEvent, goalEvent, kickoffEvent];
        }
        if (roll < goalChance + 0.08) {
            this.state.ball.owner = null;
            return [this.createEvent('penalty', taker, goalkeeper || undefined, 'miss', {
                    chanceQuality: goalChance,
                })];
        }
        if (goalkeeper) {
            this.state.ball.owner = goalkeeper;
            this.registerTouch(goalkeeper);
        }
        return [this.createEvent('penalty', taker, goalkeeper || undefined, this.random() < 0.3 ? 'save_rebound' : 'save', {
                chanceQuality: goalChance,
            })];
    }
    playRestartPass(type, taker, targetPlayer, target, speed, outcome) {
        const restartPosition = this.state.restart?.position || { x: this.state.ball.x, y: this.state.ball.y };
        const restartTarget = this.clampPoint(target);
        taker.x = restartPosition.x;
        taker.y = restartPosition.y;
        if (type !== 'pass') this.state.possession.activeAttackPattern = 'set_piece';
        this.state.ball.owner = null;
        this.state.ball.x = restartPosition.x;
        this.state.ball.y = restartPosition.y;
        this.state.ball.velocity = this.velocityTowards(restartPosition, restartTarget, speed);
        this.registerTouch(taker);
        this.state.activeBallAction = {
            type: 'pass',
            from: taker,
            teamSide: taker.side,
            origin: { ...restartPosition },
            target: restartTarget,
            targetPlayer: targetPlayer || undefined,
            inaccurate: false,
            quality: 0.76,
            estimatedArrivalTime: this.state.time + this.distance(restartPosition, restartTarget) / speed,
            passSpeed: speed,
            receiveDifficulty: type === 'goal_kick' && outcome === 'long_kick' ? 0.72 : 0.34,
            targetKind: outcome === 'long_kick' ? 'contest' : 'feet',
            route: outcome,
            restartType: type === 'pass' ? undefined : type,
            offsideCandidateIds: this.offsideCandidateIds(taker.side, restartPosition, type, taker.id),
        };
        this.state.secondBall = null;
        this.recordPassAttempt(outcome, restartTarget);
        taker.actionCooldown = 1.2;
        if (type !== 'pass') {
            this.nextPhaseAfterSnapshot = 'open_play';
            this.clearRestartAfterSnapshot = true;
        }
        return this.createEvent(type, taker, targetPlayer || undefined, outcome);
    }
    playRestartShot(type, taker, target, speed, outcome) {
        const restartPosition = this.state.restart?.position || { x: this.state.ball.x, y: this.state.ball.y };
        const quality = this.clamp((taker.attributes.freeKickTaking + taker.attributes.technique + taker.attributes.longShots) / 60, 0.25, 0.9);
        const aimedTarget = {
            x: target.x,
            y: target.y + (this.random() - 0.5) * this.pitch.goalWidth * (1.2 - quality),
        };
        taker.x = restartPosition.x;
        taker.y = restartPosition.y;
        this.state.ball.owner = null;
        this.state.ball.x = restartPosition.x;
        this.state.ball.y = restartPosition.y;
        this.state.ball.velocity = this.velocityTowards(restartPosition, aimedTarget, speed);
        this.registerTouch(taker);
        this.state.activeBallAction = {
            type: 'shot',
            from: taker,
            teamSide: taker.side,
            origin: { ...restartPosition },
            target: aimedTarget,
            inaccurate: quality < this.random(),
            quality,
            chanceQuality: quality,
            route: outcome,
            restartType: type,
            offsideCandidateIds: this.offsideCandidateIds(taker.side, restartPosition, type, taker.id),
        };
        this.state.secondBall = null;
        taker.actionCooldown = 1.4;
        this.nextPhaseAfterSnapshot = 'open_play';
        this.clearRestartAfterSnapshot = true;
        return this.createEvent(type, taker, undefined, outcome, {
            chanceQuality: quality,
        });
    }
    detectBallOut() {
        if (this.state.phase !== 'open_play') {
            return null;
        }
        if (this.state.ball.y < 0 || this.state.ball.y > this.pitch.width) {
            const lastTouchSide = this.state.ball.lastTouchSide || this.state.activeBallAction?.teamSide || 'home';
            const restartSide = this.oppositeSide(lastTouchSide);
            const y = this.state.ball.y < 0 ? 0 : this.pitch.width;
            return this.prepareRestart('throw_in', restartSide, {
                x: this.clamp(this.state.ball.x, 0, this.pitch.length),
                y,
            }, 'touchline');
        }
        if (this.state.ball.x < 0 || this.state.ball.x > this.pitch.length) {
            return this.prepareGoalLineRestart(this.state.ball.lastTouchSide || this.state.activeBallAction?.teamSide || 'home');
        }
        return null;
    }
    prepareGoalLineRestart(lastTouchSide) {
        const goalLineX = this.state.ball.x < 0 ? 0 : this.pitch.length;
        const attackingSide = this.attackingSideForGoalLine(goalLineX);
        const defendingSide = this.oppositeSide(attackingSide);
        if (lastTouchSide === attackingSide) {
            return this.prepareRestart('goal_kick', defendingSide, this.goalKickPosition(defendingSide), 'goal_line');
        }
        return this.prepareRestart('corner', attackingSide, {
            x: goalLineX,
            y: this.state.ball.y < this.pitch.width / 2 ? 0 : this.pitch.width,
        }, 'goal_line');
    }
    prepareRestart(phase, teamSide, position, reason, freeKickKind) {
        const restart = {
            phase,
            teamSide,
            position: this.clampPoint(position),
            reason,
            freeKickKind,
        };
        const taker = this.selectRestartTaker(restart);
        this.state.phase = phase;
        this.state.restart = restart;
        this.state.activeBallAction = null;
        this.state.secondBall = null;
        this.looseBallOffsideLineage = null;
        this.state.ball.x = restart.position.x;
        this.state.ball.y = restart.position.y;
        this.state.ball.velocity = { x: 0, y: 0 };
        this.state.ball.owner = taker;
        this.startPossession(teamSide, phase, phase);
        this.registerTouch(taker);
        this.placePlayersForRestart(restart, taker);
        return this.createEvent(phase, taker, undefined, reason);
    }
    placePlayersForRestart(restart, taker) {
        this.updateTacticalTargetPositions();
        this.state.players.forEach((player) => {
            if (player === taker) {
                player.x = restart.position.x;
                player.y = restart.position.y;
                player.currentIntent = this.intent('hold_shape', { ...restart.position }, {
                    duration: 1.5,
                    urgency: 0.4,
                    tacticalRisk: 0.05,
                });
                return;
            }
            const distanceToRestart = this.distance(player, restart.position);
            if (distanceToRestart < this.pitch.clearance) {
                const direction = player.side === restart.teamSide ? -1 : 1;
                player.x = this.clamp(player.x + direction * this.pitch.clearance * 2 / 3, 0, this.pitch.length);
            }
            player.currentIntent = this.intent('hold_shape', { ...player.target }, {
                duration: 2,
                urgency: 0.35,
                tacticalRisk: 0.08,
            });
        });
    }
    updateTacticalState() {
        for (const side of ['home', 'away']) {
            const base = this.baseTactics[side];
            const opponent = this.oppositeSide(side);
            const minute = this.state.time / 60;
            const scoreDiff = this.state.score[side] - this.state.score[opponent];
            const players = this.playersForSide(side);
            const averageStamina = players.length
                ? players.reduce((sum, player) => sum + player.stamina, 0) / players.length
                : 100;
            const redCards = this.pitch.players - players.length;
            const injuryLoad = players.filter((player) => player.injurySeverity !== 'none').length;
            const cardLoad = players.reduce((sum, player) => sum + player.yellowCards, 0);
            let press = base.press;
            let tempo = base.tempo;
            let mentality = base.mentality;
            if (redCards > 0) {
                press -= 14;
                tempo -= 8;
                mentality = 'defensive';
            }
            else if (scoreDiff < 0 && minute >= 60) {
                press += 10;
                tempo += 12;
                mentality = 'attacking';
            }
            else if (scoreDiff > 0 && minute >= 75) {
                press -= 8;
                tempo -= 10;
                mentality = 'defensive';
            }
            if (averageStamina < 58) {
                press -= 8;
                tempo -= 5;
            }
            if (cardLoad > 1 || injuryLoad > 0) {
                press -= 4;
            }
            this.state.tactics[side] = {
                ...base,
                press: this.clamp(press, 0, 100),
                tempo: this.clamp(tempo, 0, 100),
                mentality,
            };
        }
    }
    updateTacticalTargetPositions() {
        ['home', 'away'].forEach((side) => {
            const tactics = this.tactics(side);
            const players = this.playersForSide(side);
            const baseTargets = this.formationTargetsForRoles(players.map((player) => player.role), side, tactics, this.activePeriod());
            const hasBall = this.state.ball.owner?.side === side;
            const ball = this.state.ball;
            const direction = this.attackDirection(side);
            const possessionShift = hasBall ? 6 : -4 + (tactics.defensiveLine - 50) * 0.05;
            const ballShift = (ball.x - this.pitch.length / 2) * 0.12 * direction;
            const compactness = hasBall ? 0 : Math.max(0, (tactics.compactness - 50) / 100);
            players.forEach((player, index) => {
                const slot = baseTargets[index];
                const towardBall = this.distance(player, ball) < 24 ? 0.18 : 0.08;
                const target = {
                    x: slot.x + direction * (possessionShift + ballShift),
                    y: slot.y
                        + (ball.y - slot.y) * towardBall
                        + (this.pitch.width / 2 - slot.y) * compactness * 0.5,
                };
                player.target = this.clampPoint(target);
            });
        });
    }
    resetPlayersToFormation() {
        ['home', 'away'].forEach((side) => {
            const players = this.playersForSide(side);
            const targets = this.formationTargetsForRoles(players.map((player) => player.role), side, this.tactics(side), this.activePeriod());
            players.forEach((player, index) => {
                const target = targets[index];
                player.x = target.x;
                player.y = target.y;
                player.target = { ...target };
                player.currentIntent = this.intent('hold_shape', { ...target });
                player.actionCooldown = 0;
            });
        });
    }
    reboundTarget() {
        const {ball,activeBallAction,secondBall,phase}=this.state;
        if(this.chase&&!ball.owner&&!activeBallAction&&phase==='open_play'&&!this.poke){
            return this.clampPoint({x:ball.x+ball.velocity.x*this.tickSeconds,y:ball.y+ball.velocity.y*this.tickSeconds});
        }
        if(!this.anticipate || !this.poke || ball.owner || activeBallAction || secondBall || phase!=='open_play')return ball;
        return this.clampPoint({x:ball.x+ball.velocity.x*this.tickSeconds,y:ball.y+ball.velocity.y*this.tickSeconds});
    }
    interceptRun(side) {
        const b=this.state.ball,dt=this.tickSeconds;
        const drag=this.state.secondBall||this.poke?.id ? .9 : .985;
        const team=this.playersForSide(side);
        let target=this.reboundTarget(),runner;
        for(let step=1;step<=4;step++){
            let best=Infinity;
            for(const p of team){
                const eta=Math.max(0,this.distance(p,target)-.55)/this.playerSpeed(p);
                const arrival=p===this.poke?Math.max(eta,p.actionCooldown):eta;
                if(arrival<best){best=arrival;runner=p}
            }
            if(best<=step*dt||step===4)break;
            target=this.clampPoint({x:target.x+b.velocity.x*dt*drag**step,y:target.y+b.velocity.y*dt*drag**step});
        }
        return {runner,target};
    }
    decidePlayerIntents() {
        const ballOwner = this.state.ball.owner;
        const contestPoint = ballOwner ?? (this.chase?this.reboundTarget():this.state.secondBall??this.reboundTarget());
        const closest = {
            home: this.closestPlayerTo('home', contestPoint),
            away: this.closestPlayerTo('away', contestPoint),
        };
        const chase=this.chase&&!ballOwner&&!this.state.activeBallAction&&this.state.phase==='open_play'
            ? {home:this.interceptRun('home'),away:this.interceptRun('away')} : null;
        const activePass = this.state.activeBallAction?.type === 'pass' ? this.state.activeBallAction : null;
        this.state.players.forEach((player) => {
            player.actionCooldown = Math.max(0, player.actionCooldown - this.tickSeconds);
        });
        this.state.players.forEach((player) => {
            if (activePass?.targetPlayer === player) {
                player.currentIntent = this.intentForPassReceiver(player, activePass);
                return;
            }
            if (player === ballOwner) {
                return;
            }
            const firstToBall = (chase?.[player.side].runner??closest[player.side]) === player;
            if (!ballOwner) {
                player.currentIntent = this.state.secondBall
                    ? this.intentForSecondBall(player, firstToBall)
                    : this.intentForLooseBall(player, firstToBall);
                if(chase&&firstToBall)player.currentIntent.target=chase[player.side].target;
                return;
            }
            if (ballOwner.side === player.side) {
                player.currentIntent = this.intentForTeammateInPossession(player, ballOwner);
                return;
            }
            player.currentIntent = this.intentForOutOfPossession(player, ballOwner, firstToBall);
        });
        // Evaluate passing lanes after every runner has signalled this tick's movement.
        if (ballOwner) {
            ballOwner.currentIntent = this.intentForBallOwner(ballOwner);
        }
    }
    intentForPassReceiver(player, action) {
        return this.intent('receive_pass', this.clampPoint(action.target), {
            targetPlayerId: action.from.id,
            duration: Math.max(this.tickSeconds, (action.estimatedArrivalTime || this.state.time + 1) - this.state.time),
            urgency: action.targetKind === 'contest' ? 0.9 : 0.78,
            tacticalRisk: action.receiveDifficulty || 0.3,
        });
    }
    intentForBallOwner(player) {
        const goal = this.goalCenterAgainst(player.side);
        const distanceToGoal = this.distance(player, goal);
        const shootingRange = midfieldPositions.includes(player.role) ? 25 : 21;
        if (player.actionCooldown === 0 && distanceToGoal < shootingRange && this.random() < this.shootingIntentChance(player, distanceToGoal)) {
            return this.intent('shoot', goal, {
                duration: 1,
                urgency: 0.9,
                tacticalRisk: distanceToGoal > 24 ? 0.65 : 0.45,
            });
        }
        if (player.actionCooldown > 0) {
            return this.dribbleIntent(player);
        }
        const passTarget = this.selectPassTarget(player);
        const tactics = this.tactics(player.side);
        const tempo = tactics.tempo / 100;
        // Scale the chance of releasing the ball with elapsed time, not the number of ticks.
        const passRate = 0.12 + tempo * 0.22 + this.stylePassFrequencyBonus(tactics.style)
            + this.pressureAround(player) * 0.12;
        const passChance = 1 - Math.exp(-passRate * this.tickSeconds);
        if (passTarget && this.random() < passChance) {
            return this.intent('pass', {
                x: passTarget.x,
                y: passTarget.y,
            }, {
                targetPlayerId: passTarget.id,
                duration: 1,
                urgency: 0.7,
                tacticalRisk: this.distance(player, passTarget) > 25 ? 0.45 : 0.25,
            });
        }
        return this.dribbleIntent(player);
    }
    dribbleIntent(player) {
        const direction = this.attackDirection(player.side);
        const wide = this.isWideCarrier(player);
        const insideTarget = wide && this.hasOverlappingSupport(player);
        const goal = this.goalCenterAgainst(player.side);
        // Take smaller touches as the goal approaches, leaving room to finish or cut back.
        const depth = Math.abs(goal.x - player.x);
        const touch = Math.min(8, depth * this.tickSeconds * (wide ? 0.6 : 0.25));
        return this.intent('dribble', this.clampPoint({
            x: player.x + direction * touch,
            y: player.y + (goal.y - player.y) * (insideTarget ? 0.55 : 0.2),
        }), {
            duration: 2,
            urgency: 0.62,
            tacticalRisk: 0.38,
        });
    }
    intentForLooseBall(player, firstToBall) {
        if (firstToBall) {
            const point=this.reboundTarget();
            return this.intent('recover', {x:point.x,y:point.y}, {
                duration: 1.5,
                urgency: 0.85,
                tacticalRisk: 0.25,
            });
        }
        return this.intent('recover_shape', { ...player.target }, {
            duration: 2,
            urgency: 0.5,
            tacticalRisk: 0.12,
        });
    }
    intentForSecondBall(player, firstToBall) {
        const secondBall = this.chase?{...this.state.secondBall,...this.reboundTarget()}:this.state.secondBall;
        const anticipation = player.attributes.anticipation / 20;
        if (firstToBall) {
            return this.intent('attack_second_ball', {
                x: secondBall.x,
                y: secondBall.y,
            }, {
                duration: Math.max(this.tickSeconds, secondBall.expiresAt - this.state.time),
                urgency: 0.82 + anticipation * 0.12,
                tacticalRisk: 0.34,
            });
        }
        return this.intent('recover_shape', { ...player.target }, {
            duration: 1.5,
            urgency: 0.52,
            tacticalRisk: 0.14,
        });
    }
    intentForTeammateInPossession(player, ballOwner) {
        const distanceToBall = this.distance(player, ballOwner);
        const direction = this.attackDirection(player.side);
        const advancedBall = direction > 0 ? ballOwner.x > this.pitch.length * 0.56 : ballOwner.x < this.pitch.length * 0.44;
        if (this.isWideDefender(player) && distanceToBall < 34 && player.x * direction <= ballOwner.x * direction) {
            return this.intent('overlap', this.overlapTarget(player, ballOwner), {
                duration: 4,
                urgency: 0.76,
                tacticalRisk: 0.62,
            });
        }
        if (midfieldPositions.includes(player.role) && this.isWideCarrier(ballOwner) && advancedBall && distanceToBall < 30) {
            return this.intent('underlap', this.underlapTarget(player, ballOwner), {
                duration: 3.5,
                urgency: 0.72,
                tacticalRisk: 0.52,
            });
        }
        if (midfieldPositions.includes(player.role) && advancedBall) {
            return this.intent('attack_box', this.boxEntryTarget(player.side, player), {
                duration: 3,
                urgency: 0.72,
                tacticalRisk: 0.58,
            });
        }
        if (attackPositions.includes(player.role) && distanceToBall > 12) {
            return this.intent('make_forward_run', this.forwardRunTarget(player, ballOwner), {
                duration: 3,
                urgency: 0.78,
                tacticalRisk: 0.5,
            });
        }
        if (this.isWideAttacker(player)) {
            return this.intent('drift_wide', this.driftWideTarget(player), {
                duration: 3,
                urgency: 0.56,
                tacticalRisk: 0.34,
            });
        }
        if (distanceToBall < 28) {
            return this.intent('support_carrier', this.supportTarget(player, ballOwner), {
                duration: 2,
                urgency: 0.65,
                tacticalRisk: 0.26,
            });
        }
        return this.intent('drop_between_lines', this.betweenLinesTarget(player), {
            duration: 2.5,
            urgency: 0.45,
            tacticalRisk: 0.2,
        });
    }
    intentForOutOfPossession(player, ballOwner, firstToBall) {
        const pressDistance = this.pressDistance(player, ballOwner);
        if (this.distance(player, ballOwner) < pressDistance) {
            // The first defender closes down. Others screen the lanes from their own side.
            // A trailing marker must reach the next touch, not stop behind the previous one.
            const chasing = this.liveDecisions && firstToBall && this.distance(player,ballOwner)>1.4 &&
                (ballOwner.x-player.x)*this.attackDirection(ballOwner.side) > 0;
            const target = chasing
                ? this.pointTowards(ballOwner, this.dribbleIntent(ballOwner).target, .55)
                : firstToBall
                ? this.pointTowards(ballOwner, player, 0.75)
                : this.coverLaneTarget(player, ballOwner);
            return this.intent('press', target, {
                duration: 1.5,
                urgency: this.pressUrgency(player.side),
                tacticalRisk: this.pressRisk(player.side),
            });
        }
        if (defencePositions.includes(player.role) && this.distance(player, ballOwner) < 22) {
            return this.intent('track_runner', this.trackRunnerTarget(player, ballOwner), {
                duration: 2,
                urgency: 0.68,
                tacticalRisk: 0.22,
            });
        }
        if (midfieldPositions.includes(player.role)) {
            return this.intent('cover_passing_lane', this.coverLaneTarget(player, ballOwner), {
                duration: 2.5,
                urgency: 0.52,
                tacticalRisk: 0.18,
            });
        }
        return this.intent('hold_shape', { ...player.target }, {
            duration: 2,
            urgency: 0.35,
            tacticalRisk: 0.1,
        });
    }
    pressDistance(player, ballOwner) {
        const tactics = this.tactics(player.side);
        const defendingZones = this.fieldZonesFor(player.side, ballOwner);
        const roleBonus = attackPositions.includes(player.role)
            ? 3
            : midfieldPositions.includes(player.role)
                ? 1.5
                : 0;
        const trapBonus = this.pressTrapBonus(tactics, defendingZones);
        return 7
            + tactics.press * 0.16
            + tactics.defensiveLine * 0.05
            - tactics.compactness * 0.02
            + this.stylePressDistanceModifier(tactics.style)
            + roleBonus
            + trapBonus;
    }
    stylePressDistanceModifier(style) {
        switch (style) {
            case 'high_press':
                return 3;
            case 'low_block':
                return -6;
            case 'counter':
                return -2;
            default:
                return 0;
        }
    }
    pressTrapBonus(tactics, zones) {
        let bonus = 0;
        if (tactics.style === 'high_press' && zones.includes('attacking_third')) {
            bonus += 5;
        }
        if (tactics.focus === 'wide' && this.hasWideZone(zones)) {
            bonus += 3;
        }
        if (tactics.focus === 'central' && tactics.press >= 45 && zones.includes('central_lane')) {
            bonus += 2;
        }
        return bonus;
    }
    pressUrgency(side) {
        const tactics = this.tactics(side);
        return this.clamp(0.64 + tactics.press / 100 * 0.28 + tactics.defensiveLine / 100 * 0.08, 0.58, 0.98);
    }
    pressRisk(side) {
        const tactics = this.tactics(side);
        const compactnessCover = tactics.compactness / 100 * 0.12;
        return this.clamp(0.22 + tactics.press / 100 * 0.26 + tactics.defensiveLine / 100 * 0.18 - compactnessCover, 0.18, 0.78);
    }
    resolveBallAction() {
        const owner = this.state.ball.owner;
        if (!owner || owner.actionCooldown > 0 || this.state.activeBallAction) {
            return [];
        }
        if (owner.currentIntent.type === 'clear') {
            return [this.playRestartPass('pass', owner, undefined, owner.currentIntent.target, 30, 'long_kick')];
        }
        if (owner.currentIntent.type === 'pass' && owner.currentIntent.targetPlayerId) {
            const targetPlayer = this.playerById(owner.currentIntent.targetPlayerId);
            if (!targetPlayer) {
                return [];
            }
            return [this.startPass(owner, targetPlayer)];
        }
        if (owner.currentIntent.type === 'shoot') {
            return [this.startShot(owner)];
        }
        if (owner.currentIntent.type === 'dribble' && this.random() < 0.08) {
            owner.actionCooldown = 0.6;
            return [this.createEvent('dribble', owner, undefined, 'dribble_into_space')];
        }
        return [];
    }
    startPass(owner, targetPlayer) {
        const pressure = this.pressureAround(owner);
        const passDistance = this.distance(owner, targetPlayer);
        const quality = this.passQuality(owner, passDistance, pressure);
        const inaccurate = this.random() > quality;
        const selected=owner.currentIntent.delivery;
        const route = selected?.route??this.passRoute(owner, targetPlayer);
        const speed = this.fixedKeeper && owner.role===Position.GK && owner.currentIntent.distribution
            ? (owner.currentIntent.distribution==='long'?30:16) : this.passSpeed(route, passDistance);
        const targetKind = owner.currentIntent.distribution === 'long' ? 'contest' : this.passTargetKind(route, passDistance, this.tactics(owner.side));
        const aim = selected?.q??this.passTargetPoint(owner, targetPlayer, route, speed);
        const delivery=selected??this.planDelivery?.(owner,targetPlayer,aim,speed,route);
        const intendedTarget=delivery?.q??aim;
        const miss = inaccurate ? this.randomPoint(2.5, this.passMissDistance(passDistance, route)) : { x: 0, y: 0 };
        const errorScale=delivery ? (1-quality)*Math.min(1,passDistance/12) : 1;
        const rawTarget = {
            x: intendedTarget.x + miss.x*errorScale,
            y: intendedTarget.y + miss.y*errorScale,
        };
        const target = inaccurate ? rawTarget : this.clampPassTarget(rawTarget);
        this.state.ball.owner = null;
        if(!this.carry)this.state.ball.x = owner.x;
        if(!this.carry)this.state.ball.y = owner.y;
        this.state.ball.velocity = this.velocityTowards(this.carry?this.state.ball:owner, target, delivery?.v??speed);
        this.registerTouch(owner);
        this.state.activeBallAction = {
            type: 'pass',
            from: owner,
            teamSide: owner.side,
            origin: { x: this.state.ball.x, y: this.state.ball.y },
            target,
            targetPlayer,
            inaccurate,
            quality,
            ...(delivery?{plan:delivery}:{}),
            estimatedArrivalTime: this.state.time + (delivery?delivery.n*this.tickSeconds:this.distance(owner, target) / speed),
            passSpeed: delivery?.v??speed,
            receiveDifficulty: this.receiveDifficulty(owner, targetPlayer, passDistance, pressure, route, targetKind),
            targetKind,
            route,
            offsideCandidateIds: this.offsideCandidateIds(owner.side, owner, undefined, owner.id),
        };
        this.state.secondBall = null;
        this.recordPassAttempt(route, target);
        targetPlayer.currentIntent = this.intentForPassReceiver(targetPlayer, this.state.activeBallAction);
        owner.actionCooldown = 0.7 + (1 - this.tactics(owner.side).tempo / 100) * 0.8;
        return this.createEvent('pass', owner, targetPlayer, inaccurate ? `${route}_inaccurate` : route);
    }
    startShot(owner) {
        const goal = this.goalCenterAgainst(owner.side);
        const distanceToGoal = this.distance(owner, goal);
        const route = this.shotRoute(owner, distanceToGoal);
        const quality = this.shotQuality(owner, distanceToGoal, route);
        const target = {
            x: goal.x,
            y: goal.y + (this.random() - 0.5) * this.pitch.goalWidth * 3.2 * (1.08 - quality),
        };
        this.state.possession.activeAttackPattern = this.attackPatternFromShotRoute(route);
        this.state.ball.owner = null;
        if(!this.carry)this.state.ball.x = owner.x;
        if(!this.carry)this.state.ball.y = owner.y;
        this.state.ball.velocity = this.velocityTowards(owner, target, 34);
        this.registerTouch(owner);
        this.state.activeBallAction = {
            type: 'shot',
            from: owner,
            teamSide: owner.side,
            origin: { x: this.state.ball.x, y: this.state.ball.y },
            target,
            inaccurate: quality < this.random(),
            quality,
            chanceQuality: quality,
            route,
            offsideCandidateIds: this.offsideCandidateIds(owner.side, owner, undefined, owner.id),
        };
        this.state.secondBall = null;
        owner.actionCooldown = 1.8;
        return this.createEvent('shot', owner, undefined, route, {
            chanceQuality: quality,
        });
    }
    carryStep(p) {
        const b=this.state.ball, dt=this.tickSeconds, start=this.duelStart?.get(p)??p;
        const dx=p.x-start.x,dy=p.y-start.y,len=Math.hypot(dx,dy);
        const v=b.velocity,s=Math.hypot(v.x,v.y);
        const drag=Math.max(0,1-2*dt/(s||1));
        const roll={x:b.x+v.x*drag*dt,y:b.y+v.y*drag*dt};
        const skill=(p.attributes.dribbling+p.attributes.firstTouch)/40;
        const reach=.65+.23*skill;
        const gap=this.distance(p,roll);
        const free=gap>reach && this.distance(start,b)>.28 && s>2 &&
            dx*v.x+dy*v.y<-.35*len*s;
        if(free || (len>.01 && s>.5 && gap<=reach && this.distance(roll,this.clampPoint(roll))<.001)){
            Object.assign(b,roll,{velocity:{x:v.x*drag,y:v.y*drag}});
            if(free){
                b.owner=null;
                this.state.secondBall={x:b.x,y:b.y,expiresAt:this.state.time+4,teamSide:p.side,sourcePlayerId:p.id,source:'rebound'};
            }
            return;
        }
        if(len<.01){
            // Cushion a stopped touch instead of leaving the ball outside playing range.
            const x=b.x,y=b.y;
            this.moveTowards(b,p,Math.min(.55,Math.max(0,this.distance(p,b)-.22)));
            b.velocity={x:(b.x-x)/dt,y:(b.y-y)/dt};return;
        }
        const pressure=this.pressureAround(p);
        const lead=Math.min(reach,len*(.42+.26*(1-skill))*(1-.42*pressure));
        const dest=this.clampPoint({x:p.x+dx*lead/len,y:p.y+dy*lead/len});
        b.velocity={x:(dest.x-b.x)/dt,y:(dest.y-b.y)/dt};
        b.x=dest.x;b.y=dest.y;
    }
    canResetDuel(defender,carrier) {
        if(this.distance(defender,carrier)<=1.4)return false;
        const b=this.state.ball;
        // Body centres can separate across a ball still within the same foot's reach.
        // Keep only that direction of the pair locked while this contact persists.
        return !this.chase || (b.owner!==carrier && (!!b.owner || this.poke!==defender)) || this.distance(defender,b)>.87;
    }
    movePlayersAndBall() {
        if(this.physicalDuels && this.duelPairs){
            if(this.state.phase!=='open_play'||(!this.state.ball.owner&&!this.rebound))this.duelPairs.clear();
            if(this.rebound&&(this.state.phase!=='open_play'||this.state.activeBallAction||this.state.ball.owner))this.poke=null;
            for(const [p,others] of this.duelPairs)
                for(const q of others)if(this.canResetDuel(p,q))others.delete(q);
        }
        const shot = this.state.activeBallAction;
        if (this.fixedKeeper && shot?.type === 'shot') {
            const k=this.goalkeeperFor(this.oppositeSide(shot.teamSide));
            if(k)shot.keeperStart={x:k.x,y:k.y};
        }
        this.state.players.forEach((player) => {
            const intentTarget = player.currentIntent.target;
            const speed = this.playerSpeed(player);
            this.moveTowards(player, intentTarget, speed * this.tickSeconds);
            this.updateStamina(player);
        });
        if (this.state.ball.owner) {
            if(this.carry && this.state.phase==='open_play'){
                this.state.secondBall=null;
                this.carryStep(this.state.ball.owner);
                if(this.state.ball.owner)this.registerTouch(this.state.ball.owner);
                return;
            }
            this.state.ball.x = this.state.ball.owner.x;
            this.state.ball.y = this.state.ball.owner.y;
            this.state.ball.velocity = { x: 0, y: 0 };
            this.state.secondBall = null;
            this.looseBallOffsideLineage = null;
            this.registerTouch(this.state.ball.owner);
            return;
        }
        const ball = this.state.ball, pass = this.state.activeBallAction;
        if (this.liveDecisions && pass?.type === 'shot') { pass.previousX = ball.x; pass.previousY = ball.y; }
        const dx = ball.velocity.x * this.tickSeconds, dy = ball.velocity.y * this.tickSeconds;
        // Stop at the actual (possibly inaccurate) pass endpoint before resolving contact.
        if (this.liveDecisions && pass?.type === 'pass' &&
            (pass.target.x-ball.x)*dx+(pass.target.y-ball.y)*dy <= dx*dx+dy*dy &&
            this.distance(ball,pass.target) <= Math.hypot(dx,dy)+1e-6) {
            ball.x=pass.target.x;
            ball.y=pass.target.y;
        } else {
            ball.x+=dx;
            ball.y+=dy;
        }
        const friction = this.state.secondBall || (this.rebound && this.poke && !pass) ? 0.9 : 0.985;
        this.state.ball.velocity.x *= friction;
        this.state.ball.velocity.y *= friction;
        if (this.state.secondBall) {
            this.state.secondBall.x = this.state.ball.x;
            this.state.secondBall.y = this.state.ball.y;
            if (this.state.time >= this.state.secondBall.expiresAt) {
                this.looseBallOffsideLineage = this.state.secondBall.offsideCandidateIds
                    ? {
                        teamSide: this.state.secondBall.teamSide,
                        sourcePlayerId: this.state.secondBall.sourcePlayerId,
                        offsideCandidateIds: this.state.secondBall.offsideCandidateIds,
                    }
                    : null;
                this.state.secondBall = null;
            }
        }
    }
    detectEvents() {
        if (this.state.activeBallAction?.type === 'shot') {
            return this.detectShotOutcome(this.state.activeBallAction);
        }
        if (this.state.activeBallAction?.type === 'pass') {
            const passEvents = this.detectPassOutcome(this.state.activeBallAction);
            if (passEvents.length) {
                return passEvents;
            }
        }
        const ballOutEvent = this.detectBallOut();
        if (ballOutEvent) {
            return [ballOutEvent];
        }
        if (this.state.ball.owner) {
            return this.detectTackleOrFoul(this.state.ball.owner);
        }
        if (!this.state.activeBallAction) {
            return this.detectLooseBallRecovery();
        }
        return [];
    }
    detectTackleOrFoul(owner) {
        const defender = this.rebound ? this.playersAgainst(owner.side)
            .filter(p=>p.actionCooldown<=0&&!this.duelPairs?.get(p)?.has(owner))
            .sort((a,b)=>this.distance(a,owner)-this.distance(b,owner))[0]
            : this.nearestOpponent(owner.side, owner);
        const penaltyAreaChallenge = defender ? this.isPenaltyFoul(defender.side, owner) : false;
        const challengeRadius = penaltyAreaChallenge ? 0.95 : 1.4;
        if (!defender || this.distance(owner, defender) > challengeRadius) {
            return [];
        }
        if (defender.actionCooldown > 0) {
            return [];
        }
        // A continuous overlap is one duel. Re-arm after separation.
        if(this.physicalDuels && this.duelPairs?.get(defender)?.has(owner))return [];
        // Stay in pursuit unless the ball is within reach during the plant step.
        // Anticipation can start an attempt, never award contact.
        if(this.measured && this.physicalDuels && this.state.phase==='open_play'){
            const {gap,reach,closing}=this.standingWindow(defender,owner);
            if(gap>reach+Math.max(0,closing)*this.tickSeconds*.5)return [];
        }
        const challengeEvent = this.createEvent('challenge', defender, owner, 'standing_tackle');
        const tackleChance = this.clamp(0.04 + defender.attributes.tackling / 20 * 0.08 - owner.attributes.dribbling / 20 * 0.06 - defender.injuryPerformancePenalty * 0.04, 0.01, 0.12);
        const baseFoulChance = this.clamp(0.002
            + defender.attributes.aggression / 20 * 0.008
            + this.state.referee.strictness / 100 * 0.006
            + defender.tackleTimingRisk * 0.005, 0.001, 0.012);
        const foulChance = penaltyAreaChallenge
            ? baseFoulChance * 0.03
            : baseFoulChance;
        defender.actionCooldown = 0.55;
        if (this.random() < foulChance && (!this.carry || this.distance(owner,defender)<=.78)) {
            this.state.ball.velocity = { x: 0, y: 0 };
            return [challengeEvent, ...this.resolveFoul(defender, owner)];
        }
        if (this.physicalDuels && this.state.phase === 'open_play' && !this.state.activeBallAction)
            return this.resolveStandingContact(defender, owner, challengeEvent);
        if (this.random() < tackleChance) {
            this.state.ball.owner = defender;
            this.state.secondBall = null;
            defender.actionCooldown = 0.7;
            this.registerTouch(defender);
            return [challengeEvent, this.createEvent('tackle', defender, owner)];
        }
        return [challengeEvent];
    }
    standingWindow(d,o) {
        const b=this.state.ball, gap=this.distance(d,b);
        // Ball approach controls reach; body velocity controls duel impact. Use actual tick displacement,
        // not the next intent, for closing velocity and glancing contact.
        const velocity=p=>{
            const a=this.duelStart?.get(p)??p;
            return [(p.x-a.x)/this.tickSeconds,(p.y-a.y)/this.tickSeconds];
        };
        const [vx,vy]=velocity(d),[ux,uy]=velocity(o);
        const nx=gap?(b.x-d.x)/gap:this.attackDirection(d.side),ny=gap?(b.y-d.y)/gap:0;
        const closing=(vx-ux)*nx+(vy-uy)*ny;
        const slip=Math.abs((vx-ux)*ny-(vy-uy)*nx);
        const approach=this.carry?(vx-b.velocity.x)*nx+(vy-b.velocity.y)*ny:closing;
        const reach=.87+this.clamp(approach*.045,-.25,.16)-Math.min(.18,slip*.035);
        return {b,gap,nx,ny,ux,uy,closing,slip,reach};
    }
    resolveStandingContact(d,o,event) {
        const {b,gap,nx,ny,ux,uy,closing,slip,reach}=this.standingWindow(d,o);
        event.outcome='miss';
        if(this.carry){
            // Closing speed predicts an attempt but cannot lengthen a planted leg.
            // Lateral travel during the last half-step consumes extension.
            const start=this.duelStart?.get(d)??d;
            const vx=(d.x-start.x)/this.tickSeconds-b.velocity.x;
            const vy=(d.y-start.y)/this.tickSeconds-b.velocity.y;
            const lateral=Math.abs(vx*ny-vy*nx)*this.tickSeconds*.5;
            const extension=.87;
            if(Math.hypot(gap,lateral)>extension)return [event];
        }
        if(gap>reach)return [event];
        this.duelPairs??=new Map();
        for(const [a,b] of [[d,o],[o,d]]){
            if(!this.duelPairs.has(a))this.duelPairs.set(a,new Set());
            this.duelPairs.get(a).add(b);
        }
        const skill=(d.attributes.tackling-o.attributes.dribbling)/20;
        const margin=reach-gap+.16*skill;
        const impact=Math.hypot(closing,slip);
        if(impact<.35 && gap<.18){
            event.outcome='shield';
            return [event];
        }
        if(margin>.32 && impact<3.2 && gap<.65){
            event.outcome='control';
            b.owner=d;
            this.state.secondBall=null;
            d.actionCooldown=.7;
            this.registerTouch(d);
            return [event,this.createEvent('tackle',d,o)];
        }
        if(margin<.12+(o.currentIntent.type==='hold'?.10:0) && impact<2.6){
            event.outcome='shield';
            return [event];
        }
        if(this.rebound)this.poke=d;
        event.outcome='deflection';
        const impulse=this.clamp(1.6+.65*Math.max(0,closing)+.25*slip,1.6,6);
        b.velocity={x:.55*ux+nx*impulse,y:.55*uy+ny*impulse};
        b.owner=null;
        this.state.secondBall=null;
        this.registerTouch(d);
        return [event];
    }
    resolveFoul(defender, fouledPlayer) {
        defender.foulsCommitted += 1;
        fouledPlayer.foulsSuffered += 1;
        this.state.ball.owner = null;
        this.state.activeBallAction = null;
        const events = [
            this.createEvent('foul', defender, fouledPlayer, 'late_challenge'),
            ...this.bookingEvents(defender, fouledPlayer),
            ...this.injuryEvents(fouledPlayer, 'heavy_challenge'),
        ];
        if (this.shouldPlayAdvantage(defender, fouledPlayer)) {
            this.state.ball.owner = fouledPlayer;
            this.state.ball.velocity = { x: 0, y: 0 };
            this.state.secondBall = null;
            this.registerTouch(fouledPlayer);
            return [
                ...events,
                this.createEvent('advantage', fouledPlayer, defender, 'advantage_played'),
            ];
        }
        const restartEvent = this.prepareFoulRestart(defender, fouledPlayer);
        return [...events, restartEvent];
    }
    shouldPlayAdvantage(defender, fouledPlayer) {
        if (fouledPlayer.injurySeverity === 'forced' || defender.redCard) {
            return false;
        }
        const direction = this.attackDirection(fouledPlayer.side);
        const attackingProgress = (fouledPlayer.x - this.pitch.length / 2) * direction;
        const nearbySupport = this.playersForSide(fouledPlayer.side)
            .some((player) => player !== fouledPlayer && this.distance(player, fouledPlayer) < 12);
        return attackingProgress > 24
            && nearbySupport
            && this.state.referee.advantagePatience >= 40
            && !this.isPenaltyFoul(defender.side, fouledPlayer);
    }
    bookingEvents(defender, fouledPlayer) {
        const repeatedFoulRisk = defender.foulsCommitted >= 3 ? 0.18 : defender.foulsCommitted >= 2 ? 0.08 : 0;
        const tacticalFoulRisk = this.attackDirection(fouledPlayer.side) * (fouledPlayer.x - defender.x) > 0 ? 0.08 : 0;
        const bookingChance = this.clamp(0.04
            + this.state.referee.strictness / 100 * 0.12
            + defender.aggressionRisk * 0.1
            + defender.tackleTimingRisk * 0.08
            + repeatedFoulRisk
            + tacticalFoulRisk
            - this.state.referee.bookingThreshold / 100 * 0.08, 0.02, 0.72);
        if (this.random() >= bookingChance) {
            return [];
        }
        defender.yellowCards += 1;
        const yellowCard = this.createEvent('yellow_card', defender, fouledPlayer, defender.yellowCards > 1 ? 'second_yellow' : 'reckless_tackle');
        if (defender.yellowCards < 2) {
            return [yellowCard];
        }
        this.applyRedCard(defender);
        return [
            yellowCard,
            this.createEvent('red_card', defender, fouledPlayer, 'second_yellow'),
        ];
    }
    injuryEvents(player, cause) {
        const fatigueRisk = (100 - player.stamina) / 100 * 0.05;
        const challengeRisk = cause === 'heavy_challenge' ? 0.035 : 0.01;
        const injuryChance = this.clamp(0.006 + fatigueRisk + challengeRisk - player.attributes.naturalFitness / 20 * 0.02, 0.003, 0.18);
        if (this.random() >= injuryChance) {
            return [];
        }
        const severityRoll = this.random();
        const severity = severityRoll < 0.22 ? 'forced' : severityRoll < 0.58 ? 'minor' : 'knock';
        player.injurySeverity = severity;
        player.injuryPerformancePenalty = severity === 'forced' ? 0.45 : severity === 'minor' ? 0.18 : 0.08;
        const events = [
            this.createEvent('injury', player, undefined, severity),
        ];
        if (severity === 'forced') {
            const substitution = this.canStartSubstitutionOpportunity(player.side)
                ? this.performSubstitution(player, 'forced_injury')
                : null;
            if (substitution) {
                this.state.substitutionOpportunitiesUsed[player.side] += 1;
                events.push(substitution);
            }
        }
        return events;
    }
    prepareFoulRestart(defender, fouledPlayer) {
        const position = this.clampPoint({
            x: this.state.ball.x,
            y: this.state.ball.y,
        });
        if (this.isPenaltyFoul(defender.side, position)) {
            return this.prepareRestart('penalty', fouledPlayer.side, this.penaltySpotFor(fouledPlayer.side), 'penalty_foul');
        }
        return this.prepareRestart('free_kick', fouledPlayer.side, position, 'foul');
    }
    applyRedCard(player) {
        player.redCard = true;
        player.onPitch = false;
        this.state.players = this.state.players.filter((candidate) => candidate !== player);
        this.updateTacticalState();
        if (this.state.ball.owner === player) {
            this.state.ball.owner = null;
        }
    }
    detectSubstitutionEvents() {
        const events = [];
        for (const side of ['home', 'away']) {
            if (!this.canStartSubstitutionOpportunity(side)) {
                continue;
            }
            const eligiblePlayers = this.playersForSide(side);
            const substitutions = [];
            while (this.state.substitutionsUsed[side] < maximumSubstitutions && this.state.bench[side].length) {
                const candidate = this.substitutionCandidate(side, eligiblePlayers);
                if (!candidate) {
                    break;
                }
                eligiblePlayers.splice(eligiblePlayers.indexOf(candidate.player), 1);
                const substitution = this.performSubstitution(candidate.player, candidate.reason);
                if (!substitution) {
                    break;
                }
                substitutions.push(substitution);
            }
            if (!substitutions.length) {
                continue;
            }
            this.state.substitutionOpportunitiesUsed[side] += 1;
            events.push(...substitutions);
        }
        if (events.length) {
            this.state.phase = 'substitution';
            this.nextPhaseAfterSnapshot = 'open_play';
        }
        return events;
    }
    canStartSubstitutionOpportunity(side) {
        return this.state.substitutionsUsed[side] < maximumSubstitutions
            && this.state.substitutionOpportunitiesUsed[side] < maximumSubstitutionOpportunities
            && this.state.bench[side].length > 0;
    }
    substitutionCandidate(side, players) {
        const minute = this.state.time / 60;
        const forcedInjury = players.find((player) => player.injurySeverity === 'forced');
        if (forcedInjury) {
            return {
                player: forcedInjury,
                reason: 'forced_injury',
            };
        }
        const exhausted = players
            .filter((player) => minute >= 60 && player.stamina < 42)
            .sort((a, b) => a.stamina - b.stamina)[0];
        if (exhausted) {
            return {
                player: exhausted,
                reason: 'exhausted',
            };
        }
        const bookedDefender = players
            .filter((player) => minute >= 55 && player.yellowCards > 0 && defencePositions.includes(player.role))
            .sort((a, b) => this.pressureAround(b) - this.pressureAround(a))[0];
        if (bookedDefender && this.pressureAround(bookedDefender) > 0.25) {
            return {
                player: bookedDefender,
                reason: 'booked_defender_under_pressure',
            };
        }
        const score = this.state.score[side] - this.state.score[this.oppositeSide(side)];
        const quietForward = players
            .filter((player) => minute >= 70 && score < 0 && player.stamina < 70 && attackPositions.includes(player.role))
            .sort((a, b) => a.stamina - b.stamina)[0];
        if (quietForward) {
            return {
                player: quietForward,
                reason: 'chasing_goal',
            };
        }
        return null;
    }
    performSubstitution(outgoing, reason) {
        const bench = this.state.bench[outgoing.side];
        const replacement = this.selectSubstituteFor(outgoing);
        if (!replacement || this.state.substitutionsUsed[outgoing.side] >= maximumSubstitutions) {
            return null;
        }
        this.state.bench[outgoing.side] = bench.filter((player) => player !== replacement);
        this.state.substitutionsUsed[outgoing.side] += 1;
        outgoing.onPitch = false;
        replacement.onPitch = true;
        replacement.role = outgoing.role;
        replacement.x = outgoing.x;
        replacement.y = outgoing.y;
        replacement.target = { ...outgoing.target };
        replacement.currentIntent = this.intent('hold_shape', { ...outgoing.target }, {
            duration: 2,
            urgency: 0.5,
            tacticalRisk: 0.1,
        });
        replacement.actionCooldown = 1;
        const outgoingIndex = this.state.players.indexOf(outgoing);
        if (outgoingIndex >= 0) {
            this.state.players.splice(outgoingIndex, 1, replacement);
        }
        else {
            this.state.players.push(replacement);
        }
        if (this.state.ball.owner === outgoing) {
            this.state.ball.owner = replacement;
            this.registerTouch(replacement);
        }
        return this.createEvent('substitution', replacement, outgoing, reason);
    }
    selectSubstituteFor(outgoing) {
        const bench = this.state.bench[outgoing.side];
        const roleScore = (player) => {
            if (player.role === outgoing.role) {
                return 0;
            }
            if (player.role === Position.GK && outgoing.role !== Position.GK) {
                return 50;
            }
            if (outgoing.role === Position.GK) {
                return player.role === Position.GK ? 1 : 50;
            }
            if (defencePositions.includes(outgoing.role)) {
                return defencePositions.includes(player.role) ? 2 : 20;
            }
            if (midfieldPositions.includes(outgoing.role)) {
                return midfieldPositions.includes(player.role) ? 2 : 16;
            }
            if (attackPositions.includes(outgoing.role)) {
                return attackPositions.includes(player.role) ? 2 : 18;
            }
            return 10;
        };
        return bench
            .slice()
            .sort((a, b) => {
            const aScore = roleScore(a) - a.stamina / 100;
            const bScore = roleScore(b) - b.stamina / 100;
            return aScore - bScore;
        })[0] || null;
    }
    isPenaltyFoul(defendingSide, position) {
        const ownGoal = this.goalCenterAgainst(this.oppositeSide(defendingSide));
        const depth = this.pitch.boxDepth;
        const inPenaltyDepth = ownGoal.x === 0
            ? position.x <= depth
            : position.x >= this.pitch.length - depth;
        const inPenaltyWidth = Math.abs(position.y - this.pitch.width / 2) <= this.pitch.boxWidth / 2;
        return inPenaltyDepth && inPenaltyWidth;
    }
    ballIsInPenaltyArea(defendingSide, position) {
        const ownGoal = this.goalCenterAgainst(this.oppositeSide(defendingSide));
        const inPenaltyDepth = ownGoal.x === 0
            ? position.x <= this.pitch.boxDepth
            : position.x >= this.pitch.length - this.pitch.boxDepth;
        const inPenaltyWidth = Math.abs(position.y - this.pitch.width / 2) <= this.pitch.boxWidth / 2;
        return inPenaltyDepth && inPenaltyWidth;
    }
    penaltySpotFor(side) {
        const goal = this.goalCenterAgainst(side);
        const direction = this.attackDirection(side);
        return {
            x: goal.x - direction * this.pitch.spot,
            y: this.pitch.width / 2,
        };
    }
    detectLooseBallRecovery() {
        // A defender still planting the tackling foot cannot immediately
        // trap the outgoing ball. Other players can meet it on the first step.
        const b=this.state.ball;
        const poke=this.rebound&&this.poke&&!this.state.secondBall;
        const player = (poke || this.chase) ? this.state.players.filter(p=>{
            if(poke && p===this.poke && p.actionCooldown>this.tickSeconds)return false;
            const start=this.duelStart?.get(p)??p;
            const speed=Math.hypot(b.velocity.x-(p.x-start.x)/this.tickSeconds,
                                   b.velocity.y-(p.y-start.y)/this.tickSeconds);
            return this.distance(p,b)<=.78-Math.min(.28,speed*.035);
        }).sort((a,c)=>this.distance(a,b)-this.distance(c,b))[0]
        : this.closestPlayer({ x: b.x, y: b.y });
        const recoveryRadius = this.state.secondBall ? 2.2 : 1.6;
        if (!player || this.distance(player, this.state.ball) > recoveryRadius) {
            return [];
        }
        const secondBall = this.state.secondBall;
        const offsideLineage = secondBall || this.looseBallOffsideLineage;
        const offsideCandidateIds = offsideLineage?.offsideCandidateIds || [];
        const offsideEvents = this.resolveOffside(player, offsideCandidateIds, offsideLineage ? this.playerById(offsideLineage.sourcePlayerId) : undefined);
        if (offsideEvents.length) {
            return offsideEvents;
        }
        if (offsideLineage && player.side !== offsideLineage.teamSide) {
            const interferingPlayer = offsideCandidateIds
                .map((playerId) => this.playerById(playerId))
                .filter((candidate) => Boolean(candidate
                && this.distance(candidate, this.state.ball) <= recoveryRadius
                && this.distance(candidate, player) <= 3.2))
                .sort((a, b) => this.distance(a, this.state.ball) - this.distance(b, this.state.ball))[0];
            if (interferingPlayer) {
                return this.resolveOffside(interferingPlayer, offsideCandidateIds, this.playerById(offsideLineage.sourcePlayerId), 'interfering_with_opponent');
            }
        }
        this.state.ball.owner = player;
        this.state.ball.velocity = { x: 0, y: 0 };
        this.state.secondBall = null;
        this.looseBallOffsideLineage = null;
        player.actionCooldown = secondBall ? 0.42 : 0.35;
        this.registerTouch(player);
        if (secondBall) {
            this.recordSecondBallRecovery(secondBall.source);
        }
        return [this.createEvent('recovery', player)];
    }
    detectPassOutcome(action) {
        const interferenceEvents = this.resolveOffsideInterference(action);
        if (interferenceEvents.length) {
            return interferenceEvents;
        }
        const goalkeeperEvent = this.detectGoalkeeperSetPieceAction(action);
        if (goalkeeperEvent) {
            return [goalkeeperEvent];
        }
        const sweepEvent = this.detectGoalkeeperSweep(action);
        if (sweepEvent) {
            return [sweepEvent];
        }
        const aerialDuelEvent = this.detectAerialDuel(action);
        if (aerialDuelEvent) {
            return [aerialDuelEvent];
        }
        if (this.ballOutsidePitch() && this.random() < this.keepOverhitPassInPlayChance(action)) {
            return [this.createSecondBall(action, 'overhit_pass_second_ball')];
        }
        const interceptor = this.playersAgainst(action.teamSide)
            .filter((player) => this.distance(player, this.state.ball) < (this.chase ? .87 : 1.8))
            .sort((a, b) => this.distance(a, this.state.ball) - this.distance(b, this.state.ball))[0];
        if (interceptor && (action.inaccurate || this.random() < this.interceptionChance(interceptor, action))) {
            if (['cross', 'cutback'].includes(action.route || '') && this.fieldZonesFor(action.teamSide, this.state.ball).includes('final_third')) {
                this.registerTouch(interceptor);
                if (this.random() < 0.34) {
                    return [this.prepareRestart('corner', action.teamSide, {
                            x: this.goalCenterAgainst(action.teamSide).x,
                            y: this.state.ball.y < this.pitch.width / 2 ? 0 : this.pitch.width,
                        }, 'goal_line')];
                }
                return [this.createSecondBall(action, 'blocked_cross_second_ball')];
            }
            this.state.ball.owner = interceptor;
            this.state.ball.velocity = { x: 0, y: 0 };
            this.state.activeBallAction = null;
            this.state.secondBall = null;
            interceptor.actionCooldown = 0.75;
            this.registerTouch(interceptor);
            return [this.createEvent('interception', interceptor, action.from)];
        }
        if (action.targetPlayer && this.distance(action.targetPlayer, this.state.ball) < (this.chase ? .87 : this.receiveZone(action))) {
            return this.resolveFirstTouch(action);
        }
        if (this.distance(this.state.ball, action.target) < (this.chase ? .01 : this.passTargetZone(action)) || this.ballIsSlow()) {
            return [this.createSecondBall(action, action.inaccurate ? 'misplaced_pass' : 'heavy_pass')];
        }
        return [];
    }
    resolveFirstTouch(action) {
        const receiver = action.targetPlayer;
        const offsideEvents = this.resolveOffside(receiver, action.offsideCandidateIds, action.from);
        if (offsideEvents.length) {
            return offsideEvents;
        }
        const pressure = this.pressureAround(receiver);
        const firstTouchChance = this.firstTouchChance(receiver, action, pressure);
        const roll = this.random();
        if (roll < firstTouchChance) {
            this.state.ball.owner = receiver;
            this.state.ball.x = receiver.x;
            this.state.ball.y = receiver.y;
            this.state.ball.velocity = { x: 0, y: 0 };
            this.state.activeBallAction = null;
            this.state.secondBall = null;
            receiver.actionCooldown = roll < firstTouchChance * 0.82 ? 0.18 : 0.45;
            this.registerTouch(receiver);
            this.recordSuccessfulPass(action.route || 'open_play', receiver);
            return [this.createEvent('receive', receiver, action.from, roll < firstTouchChance * 0.82 ? 'clean_receive' : 'heavy_touch_retained')];
        }
        const opponent = this.nearestOpponent(action.teamSide, receiver);
        const interceptionWindow = opponent && this.distance(opponent, receiver) < 3.2;
        const interceptionChance = opponent
            ? this.clamp(0.12 + this.interceptionChance(opponent, action) * 0.45 + pressure * 0.24, 0.12, 0.68)
            : 0;
        if (opponent && interceptionWindow && this.random() < interceptionChance && (!this.chase || this.distance(opponent,this.state.ball)<=.78)) {
            this.state.ball.owner = opponent;
            this.state.ball.x = opponent.x;
            this.state.ball.y = opponent.y;
            this.state.ball.velocity = { x: 0, y: 0 };
            this.state.activeBallAction = null;
            this.state.secondBall = null;
            opponent.actionCooldown = 0.75;
            this.registerTouch(opponent);
            return [this.createEvent('interception', opponent, action.from, 'poor_first_touch')];
        }
        this.registerTouch(receiver);
        return [this.createSecondBall(action, 'loose_first_touch', receiver, this.offsideCandidateIds(receiver.side, this.state.ball, undefined, receiver.id))];
    }
    resolveOffsideInterference(action) {
        const target = action.targetPlayer;
        if (!target || !action.offsideCandidateIds?.includes(target.id)) {
            return [];
        }
        if (this.distance(target, this.state.ball) >= this.receiveZone(action)) {
            return [];
        }
        const opponent = this.nearestOpponent(action.teamSide, target);
        if (!opponent || this.distance(target, opponent) > 3.2) {
            return [];
        }
        return this.resolveOffside(target, action.offsideCandidateIds, action.from, 'interfering_with_opponent');
    }
    resolveOffside(player, offsideCandidateIds, sourcePlayer, outcome = 'involved_in_active_play') {
        if (!this.pitch.offside || !offsideCandidateIds?.includes(player.id)) {
            return [];
        }
        const position = this.clampPoint(player);
        this.state.ball.owner = null;
        this.state.ball.x = position.x;
        this.state.ball.y = position.y;
        this.state.ball.velocity = { x: 0, y: 0 };
        const offsideEvent = this.createEvent('offside', player, sourcePlayer, outcome);
        const restartEvent = this.prepareRestart('free_kick', this.oppositeSide(player.side), position, 'offside', 'indirect');
        return [offsideEvent, restartEvent];
    }
    firstTouchChance(receiver, action, pressure) {
        const firstTouch = receiver.attributes.firstTouch / 20;
        const composure = receiver.attributes.composure / 20;
        const technique = receiver.attributes.technique / 20;
        const passSpeed = (action.passSpeed || 24) / 34;
        const receiveDifficulty = action.receiveDifficulty || 0.35;
        const targetKindPenalty = action.targetKind === 'contest' ? 0.18 : action.targetKind === 'space' ? 0.08 : 0;
        const distanceMoved = this.distance(receiver, action.target);
        return this.clamp(0.62
            + action.quality * 0.26
            + firstTouch * 0.18
            + composure * 0.12
            + technique * 0.08
            - pressure * 0.14
            - receiveDifficulty * 0.12
            - passSpeed * 0.04
            - targetKindPenalty
            - distanceMoved / 100, 0.4, 0.96);
    }
    createSecondBall(action, outcome, sourcePlayer = action.from, offsideCandidateIds = action.offsideCandidateIds) {
        // An unclaimed pass has no contact impulse at the intended destination.
        const rolling=this.rollout === true && this.chase && (outcome==='heavy_pass'||outcome==='misplaced_pass');
        const spill=this.chase&&outcome==='loose_first_touch';
        const ball=this.state.ball;
        const point = spill||rolling ? {x:ball.x,y:ball.y} : this.secondBallPoint(action);
        if (!rolling && !spill && this.shouldSecondBallRunOut(action, point)) {
            this.state.activeBallAction = null;
            this.state.secondBall = null;
            this.state.ball.owner = null;
            this.state.ball.x = point.x;
            this.state.ball.y = point.y < this.pitch.width / 2 ? -0.1 : this.pitch.width + 0.1;
            this.state.ball.velocity = { x: 0, y: 0 };
            return this.prepareRestart('throw_in', this.oppositeSide(action.teamSide), {
                x: this.clamp(point.x, 0, this.pitch.length),
                y: point.y < this.pitch.width / 2 ? 0 : this.pitch.width,
            }, 'touchline');
        }
        const speed = action.targetKind === 'contest' ? 2.2 : 1.2;
        const center = { x: point.x, y: this.pitch.width / 2 };
        this.state.ball.owner = null;
        this.state.ball.x = point.x;
        this.state.ball.y = point.y;
        if(spill){
            const p=sourcePlayer,start=this.duelStart?.get(p)??p;
            const vx=(p.x-start.x)/this.tickSeconds,vy=(p.y-start.y)/this.tickSeconds;
            const residual=this.distance(p,ball)>.87?1:1-p.attributes.firstTouch/20;
            ball.velocity={x:vx+(ball.velocity.x-vx)*residual,y:vy+(ball.velocity.y-vy)*residual};
        }else if(!rolling) this.state.ball.velocity = this.velocityTowards(point, center, 0.2 + this.random() * speed);
        this.state.activeBallAction = null;
        this.state.secondBall = {
            x: point.x,
            y: point.y,
            expiresAt: this.state.time + (action.targetKind === 'contest' ? 5 : 4),
            teamSide: action.teamSide,
            sourcePlayerId: sourcePlayer.id,
            source: 'second_ball',
            offsideCandidateIds,
        };
        this.looseBallOffsideLineage = null;
        return this.createEvent('second_ball', action.targetPlayer || action.from, action.from, outcome);
    }
    shouldSecondBallRunOut(action, point) {
        if (!action.inaccurate) {
            return false;
        }
        if (point.y < this.pitch.width * .32 || point.y > this.pitch.width * .68) {
            return this.random() < 0.24;
        }
        return this.random() < 0.045;
    }
    secondBallPoint(action) {
        const origin = action.origin || action.from;
        const target = this.clampPassTarget(action.target);
        const nearLine = target.x < 5 || target.x > this.pitch.length - 5 || target.y < 5 || target.y > this.pitch.width - 5;
        if (nearLine && action.inaccurate && this.distance(origin, target) > 24) {
            return this.clampPassTarget(target);
        }
        return this.clampPassTarget({
            x: target.x,
            y: target.y,
        });
    }
    receiveZone(action) {
        const difficulty = action.receiveDifficulty || 0.35;
        const base = action.targetKind === 'feet' ? 2.1 : action.targetKind === 'space' ? 2.6 : 3;
        return this.clamp(base - difficulty * 0.45 + action.quality * 0.35, 1.7, 3.2);
    }
    passTargetZone(action) {
        if (action.targetKind === 'contest') {
            return 3.4;
        }
        return action.inaccurate ? 2.8 : 2.2;
    }
    keepOverhitPassInPlayChance(action) {
        if (action.targetKind === 'contest') {
            return 0.65;
        }
        if (action.inaccurate) {
            return 0.74;
        }
        return 0.9;
    }
    detectGoalkeeperSetPieceAction(action) {
        if (!['corner', 'cross', 'cutback'].includes(action.restartType || action.route || '')) {
            return null;
        }
        const goalkeeper = this.goalkeeperFor(this.oppositeSide(action.teamSide));
        if (!goalkeeper || this.distance(goalkeeper, this.state.ball) > 13 || !this.ballIsInPenaltyArea(goalkeeper.side, this.state.ball)) {
            return null;
        }
        const claimChance = this.clamp(0.18
            + goalkeeper.attributes.aerialReach / 20 * 0.18
            + goalkeeper.attributes.commandOfArea / 20 * 0.16
            + goalkeeper.attributes.handling / 20 * 0.12
            - action.quality * 0.08, 0.16, 0.68);
        const roll = this.random();
        this.state.activeBallAction = null;
        if (roll < claimChance) {
            this.state.ball.owner = goalkeeper;
            this.state.ball.x = goalkeeper.x;
            this.state.ball.y = goalkeeper.y;
            this.state.ball.velocity = { x: 0, y: 0 };
            this.state.secondBall = null;
            goalkeeper.actionCooldown = 1;
            this.registerTouch(goalkeeper);
            return this.createEvent('goalkeeper_claim', goalkeeper, action.from, action.restartType || action.route);
        }
        if (roll < claimChance + goalkeeper.attributes.tendencyToPunch / 20 * 0.22) {
            this.state.ball.owner = null;
            this.state.ball.velocity = {
                x: -this.attackDirection(action.teamSide) * (10 + this.random() * 8),
                y: (this.random() - 0.5) * 12,
            };
            this.state.secondBall = null;
            this.registerTouch(goalkeeper);
            return this.createEvent('goalkeeper_punch', goalkeeper, action.from, action.restartType || action.route);
        }
        this.state.activeBallAction = action;
        return null;
    }
    detectGoalkeeperSweep(action) {
        if (action.route !== 'through_ball') {
            return null;
        }
        const goalkeeper = this.goalkeeperFor(this.oppositeSide(action.teamSide));
        if (!goalkeeper || this.distance(goalkeeper, this.state.ball) > 11) {
            return null;
        }
        const targetGoal = this.goalCenterAgainst(action.teamSide);
        if (this.distance(this.state.ball, targetGoal) > 24) {
            return null;
        }
        const sweepChance = this.clamp(0.18
            + goalkeeper.attributes.rushingOut / 20 * 0.24
            + goalkeeper.attributes.oneOnOnes / 20 * 0.12
            - action.quality * 0.12, 0.12, 0.58);
        if (this.random() >= sweepChance) {
            return null;
        }
        this.state.ball.owner = goalkeeper;
        this.state.ball.x = goalkeeper.x;
        this.state.ball.y = goalkeeper.y;
        this.state.ball.velocity = { x: 0, y: 0 };
        this.state.activeBallAction = null;
        this.state.secondBall = null;
        goalkeeper.actionCooldown = 0.9;
        this.registerTouch(goalkeeper);
        return this.createEvent('goalkeeper_claim', goalkeeper, action.from, 'sweeper_keeper');
    }
    detectAerialDuel(action) {
        if (action.restartType !== 'goal_kick' || action.route !== 'long_kick' || !action.targetPlayer) {
            return null;
        }
        if (this.distance(action.targetPlayer, this.state.ball) > 2.4) {
            return null;
        }
        const opponent = this.nearestOpponent(action.teamSide, action.targetPlayer);
        if (!opponent || this.distance(opponent, action.targetPlayer) > 5) {
            return null;
        }
        const targetScore = action.targetPlayer.attributes.heading + action.targetPlayer.attributes.jumpingReach + action.targetPlayer.attributes.strength;
        const opponentScore = opponent.attributes.heading + opponent.attributes.jumpingReach + opponent.attributes.strength;
        const winChance = this.clamp(0.5 + (targetScore - opponentScore) / 120, 0.25, 0.75);
        const roll = this.random();
        this.state.activeBallAction = null;
        this.state.ball.velocity = { x: 0, y: 0 };
        if (roll < winChance) {
            this.state.ball.owner = action.targetPlayer;
            this.state.secondBall = null;
            action.targetPlayer.actionCooldown = 0.8;
            this.registerTouch(action.targetPlayer);
            return this.createEvent('aerial_duel', action.targetPlayer, opponent, 'attacker_wins');
        }
        if (roll > 0.92) {
            this.registerTouch(action.targetPlayer);
            this.state.ball.owner = null;
            this.state.ball.velocity = this.randomPoint(3, 8);
            this.state.secondBall = {
                x: this.state.ball.x,
                y: this.state.ball.y,
                expiresAt: this.state.time + 5,
                teamSide: action.teamSide,
                sourcePlayerId: action.targetPlayer.id,
                source: 'second_ball',
                offsideCandidateIds: this.offsideCandidateIds(action.targetPlayer.side, this.state.ball, undefined, action.targetPlayer.id),
            };
            this.looseBallOffsideLineage = null;
            return this.createEvent('aerial_duel', action.targetPlayer, opponent, 'loose_second_ball');
        }
        this.state.ball.owner = opponent;
        this.state.secondBall = null;
        opponent.actionCooldown = 0.8;
        this.registerTouch(opponent);
        return this.createEvent('aerial_duel', opponent, action.targetPlayer, 'defender_wins');
    }
    // Closest approach in relative motion, clipped to this tick and the goal plane.
    // Optional lab model: conditional handling after the geometric reach test.
    contactSaveChance(k,window) {
        const {gap,reach,seconds,speed}=window;
        const stretch=this.clamp((gap-.35)/Math.max(.1,reach-.35),0,1);
        const skill=(k.attributes.reflexes+k.attributes.handling)/40;
        const rushed=this.clamp((.35-seconds)/.35,0,1);
        const pace=this.clamp((speed-12)/18,0,1);
        return this.clamp(1-(.12+.88*stretch*stretch)*(.96-.48*skill)
            -.22*rushed*pace-.08*pace*(1-skill),.05,.99);
    }
    // Height above rolling centre. First landing ends the vertical phase.
    shotHeight(a,t) {
        return Math.max(0,(a.vz||0)*t-4.905*t*t);
    }
    keeperWindow(action,k,dir) {
        const a={x:action.previousX??action.origin.x,y:action.previousY??action.origin.y};
        const b=this.state.ball, dx=b.x-a.x,dy=b.y-a.y;
        const line=dir>0?this.pitch.length:0;
        if(dx*dir<=0 || (line-a.x)*dir<0)return {reachable:false,on:false};
        const end=(line-a.x)/dx;
        const on=Math.abs(a.y+dy*end-this.pitch.width/2)<=this.pitch.goalWidth/2;
        if(action.vz && end<=1 && this.shotHeight(action,(action.flightSeconds||0)+end*this.tickSeconds)+.22>this.barHeight)
            return {reachable:false,on:false};
        if(!k||k.role!==Position.GK||!on)return {reachable:false,on};
        const start=action.keeperStart??k;
        const rx=a.x-start.x, ry=a.y-start.y;
        const vx=dx-(k.x-start.x),vy=dy-(k.y-start.y);
        const t=this.clamp(-(rx*vx+ry*vy)/(vx*vx+vy*vy||1),0,Math.min(1,end));
        const seconds=t*this.tickSeconds+(this.contactGeometry?(action.flightSeconds??0):0);
        if(this.contactGeometry){
            const gap=Math.hypot(rx+t*vx,ry+t*vy);
            const speed=Math.hypot(dx,dy)/this.tickSeconds;
            const reaction=.22-.08*k.attributes.reflexes/20;
            const reach=.76+Math.min(.84,Math.max(0,seconds-reaction)*4.2);
            const high=action.vz?Math.max(0,this.shotHeight(action,seconds)-1.55):0;
            const span=Math.hypot(gap,high);
            return {reachable:rx*dir<=0&&span<=reach,on,gap:span,reach,seconds,speed};
        }
        const reach=.76+Math.min(.84,Math.max(0,seconds-.05)*4.2);
        const reachable=(a.x-start.x)*dir<=.45 && Math.hypot(rx+t*vx,ry+t*vy)<=reach;
        return {reachable,on};
    }
    detectShotOutcome(action) {
        const blockEvent = this.detectShotBlock(action);
        if (blockEvent) {
            return [blockEvent];
        }
        const attackingDirection = this.attackDirection(action.teamSide);
        const crossedGoalLine = attackingDirection > 0
            ? this.state.ball.x >= this.pitch.length
            : this.state.ball.x <= 0;
        const goalY = this.pitch.width / 2;
        const goalkeeper = this.goalkeeperFor(this.oppositeSide(action.teamSide));
        // Give the keeper a single save attempt where the shot actually passes them.
        let early = false;
        const window=this.fixedKeeper?this.keeperWindow(action,goalkeeper,attackingDirection):null;
        if(this.contactGeometry)action.flightSeconds=(action.flightSeconds??0)+this.tickSeconds;
        if(window&&!crossedGoalLine){
            if(!window.reachable||action.saveTried)return [];
            early=true;
        }else if (!crossedGoalLine) {
            if (!this.liveDecisions || !goalkeeper || action.saveTried ||
                Math.abs(action.target.y-goalY) > this.pitch.goalWidth/2) return [];
            const t = (goalkeeper.x-action.previousX)/(this.state.ball.x-action.previousX);
            if (!(t >= 0 && t <= 1) ||
                Math.abs(action.previousY+t*(this.state.ball.y-action.previousY)-goalkeeper.y)>1.5) return [];
            early = true;
        }
        const inGoalFrame = window ? window.on : early || Math.abs(this.state.ball.y - goalY) <= this.pitch.goalWidth / 2;
        const goalkeeperQuality = goalkeeper ? goalkeeper.player.ratingAverage() / 20 : 0.55;
        const saveChance = this.contactGeometry && window?.reachable ? this.contactSaveChance(goalkeeper,window) : this.clamp(0.48 + goalkeeperQuality * 0.34 - action.quality * 0.28, 0.34, 0.82);
        // A keeper already passed by the shooter cannot collect a shot at the line.
        const stranded = window ? !window.reachable : this.liveDecisions && (!goalkeeper ||
            ((action.previousX ?? action.origin.x) - goalkeeper.x) * attackingDirection > 1.25);
        if (inGoalFrame && (stranded || action.saveTried || this.random() > saveChance)) {
            if (early) {
                action.saveTried = true;
                return [];
            }
            this.state.score[action.teamSide] += 1;
            this.state.ball.velocity = { x: 0, y: 0 };
            this.state.activeBallAction = null;
            const goalEvent = this.createEvent('goal', action.from, undefined, `${action.route || 'open_play'}_goal`, {
                chanceQuality: action.chanceQuality || action.quality,
            });
            goalEvent.replayWindow = this.replayWindowForGoal();
            this.resetForKickoff(this.oppositeSide(action.teamSide));
            this.state.phase = 'kickoff';
            this.nextPhaseAfterSnapshot = 'open_play';
            const kickoffEvent = this.createEvent('kickoff', this.state.ball.owner || undefined);
            return [goalEvent, kickoffEvent];
        }
        this.state.ball.velocity = { x: 0, y: 0 };
        this.state.activeBallAction = null;
        if (inGoalFrame && goalkeeper) {
            const spill = this.random() < 0.18;
            const closeDown = this.distance(action.from, goalkeeper) < 16;
            if (spill) {
                this.state.ball.owner = null;
                this.state.ball.x = this.clamp(goalkeeper.x + this.attackDirection(action.teamSide) * -2, 0, this.pitch.length);
                this.state.ball.y = this.clamp(goalkeeper.y + (this.random() - 0.5) * 7, 0, this.pitch.width);
                this.state.ball.velocity = { x: 0, y: 0 };
                if(this.setFeet && action.glove){
                    const hit=action.glove;
                    Object.assign(this.state.ball,{x:hit.x,y:hit.y,velocity:{
                        x:-attackingDirection*hit.speed*.25,
                        y:Math.sign(hit.y-goalkeeper.y)*hit.speed*.15
                    }});
                }
                this.state.secondBall = {
                    x: this.state.ball.x,
                    y: this.state.ball.y,
                    expiresAt: this.state.time + 4,
                    teamSide: action.teamSide,
                    sourcePlayerId: action.from.id,
                    source: 'rebound',
                    offsideCandidateIds: action.offsideCandidateIds,
                };
                this.registerTouch(goalkeeper);
                return [this.createEvent('save', goalkeeper, action.from, 'goalkeeper_spill', {
                        chanceQuality: action.chanceQuality || action.quality,
                    })];
            }
            this.state.ball.owner = goalkeeper;
            this.state.ball.x = goalkeeper.x;
            this.state.ball.y = goalkeeper.y;
            this.state.secondBall = null;
            goalkeeper.actionCooldown = 1;
            this.registerTouch(goalkeeper);
            return [this.createEvent('save', goalkeeper, action.from, closeDown ? 'close_down_one_v_one' : 'positioned_save', {
                    chanceQuality: action.chanceQuality || action.quality,
                })];
        }
        if (!inGoalFrame && this.random() < 0.16) {
            const missEvent = this.createEvent('miss', action.from, undefined, `${action.route || 'open_play'}_deflected_behind`, {
                chanceQuality: action.chanceQuality || action.quality,
            });
            const restartEvent = this.prepareRestart('corner', action.teamSide, {
                x: this.goalCenterAgainst(action.teamSide).x,
                y: this.state.ball.y < this.pitch.width / 2 ? 0 : this.pitch.width,
            }, 'goal_line');
            return [missEvent, restartEvent];
        }
        const missEvent = this.createEvent('miss', action.from, undefined, `${action.route || 'open_play'}_miss`, {
            chanceQuality: action.chanceQuality || action.quality,
        });
        const restartEvent = this.prepareGoalLineRestart(action.teamSide);
        return [missEvent, restartEvent];
    }
    shotCrossing(a) {
        const b=this.state.ball,x=a.previousX,y=a.previousY,dx=b.x-x,dy=b.y-y;
        const dir=this.attackDirection(a.teamSide);
        if(!Number.isFinite(x)||dx*dir<=0)return null;
        const end=Math.min(1,((dir>0?this.pitch.length:0)-x)/dx);
        const keeper=this.goalkeeperFor(this.oppositeSide(a.teamSide));
        const limit=keeper&&(keeper.x-x)*dir>0?Math.min(end,(keeper.x-x)/dx):end;
        let hit;
        for(const p of this.playersAgainst(a.teamSide)){
            if(p===this.goalkeeperFor(this.oppositeSide(a.teamSide)))continue;
            const start=this.duelStart?.get(p)??p;
            const u=start.x-x,v=start.y-y,h=p.x-start.x-dx,k=p.y-start.y-dy;
            const t=-(u*h+v*k)/(h*h+k*k);
            if(!(t>0&&t<=limit)||u*dir<=0)continue;
            const gap=Math.hypot(u+h*t,v+k*t);
            const z=this.shotHeight(a,(a.flightSeconds||0)+t*this.tickSeconds);
            if(z>1.78 || (z>.7&&gap>.35))continue;
            if(gap<=.78&&(!hit||t<hit.t))hit={p,gap,t,x:x+t*dx,y:y+t*dy,dist:Math.hypot(u,v),vx:(p.x-start.x)*4,vy:(p.y-start.y)*4,endGap:this.distance(p,b)};
        }
        return hit ?? null;
    }
    detectShotBlock(action) {
        const contact=this.sweptBlock?this.shotCrossing(action):null;
        const blocker = this.sweptBlock?contact?.p : this.playersAgainst(action.teamSide)
            .filter((player) => player.role !== Position.GK && this.distance(player, this.state.ball) < 1.6)
            .sort((a, b) => this.distance(a, this.state.ball) - this.distance(b, this.state.ball))[0];
        if (!blocker) {
            return null;
        }
        const blockChance = this.clamp(0.18 + blocker.attributes.bravery / 20 * 0.16 + blocker.attributes.positioning / 20 * 0.16 - action.quality * 0.18, 0.12, 0.55);
        // A low ball may strike the supporting leg even if the active block fails.
        const passive = this.plant && contact ? legCoverage(contact.gap,this.shotHeight(action,(action.flightSeconds||0)+contact.t*this.tickSeconds)) : 0;
        if (this.random() >= blockChance + (1-blockChance)*passive && !(this.arc && action.vz!=null && contact?.gap<.26 && this.shotHeight(action,(action.flightSeconds||0)+contact.t*this.tickSeconds)>.65)) {
            return null;
        }
        if(contact){
            action.blockTime=contact.t;
            this.state.ball.x=contact.x;
            this.state.ball.y=contact.y;
        }
        this.state.ball.owner = null;
        this.state.ball.velocity = this.randomPoint(5, 12);
        this.state.activeBallAction = null;
        this.state.secondBall = {
            x: this.state.ball.x,
            y: this.state.ball.y,
            expiresAt: this.state.time + 4,
            teamSide: action.teamSide,
            sourcePlayerId: action.from.id,
            source: 'rebound',
            offsideCandidateIds: action.offsideCandidateIds,
        };
        this.registerTouch(blocker);
        return this.createEvent('blocked_shot', blocker, action.from, action.route || 'shot_block', {
            chanceQuality: action.chanceQuality || action.quality,
        });
    }
    snapshot(events) {
        return {
            time: this.state.time,
            period: this.state.period,
            phase: this.state.phase,
            addedTime: { ...this.state.addedTime },
            score: { ...this.state.score },
            ball: {
                x: this.round(this.state.ball.x),
                y: this.round(this.state.ball.y),
                velocity: {
                    x: this.round(this.state.ball.velocity.x),
                    y: this.round(this.state.ball.velocity.y),
                },
                ownerId: this.state.ball.owner?.id || null,
            },
            activePassTarget: this.state.activeBallAction?.type === 'pass'
                ? {
                    x: this.round(this.state.activeBallAction.target.x),
                    y: this.round(this.state.activeBallAction.target.y),
                }
                : null,
            activeShot: this.state.activeBallAction?.type === 'shot'
                ? {
                    route: this.state.activeBallAction.route || 'open_play',
                    chanceQuality: this.round(this.state.activeBallAction.chanceQuality || this.state.activeBallAction.quality),
                    target: {
                        x: this.round(this.state.activeBallAction.target.x),
                        y: this.round(this.state.activeBallAction.target.y),
                    },
                }
                : null,
            secondBall: this.state.secondBall
                ? {
                    x: this.round(this.state.secondBall.x),
                    y: this.round(this.state.secondBall.y),
                    expiresAt: this.roundTime(this.state.secondBall.expiresAt),
                    source: this.state.secondBall.source,
                }
                : null,
            possession: this.possessionSnapshot(),
            fieldZones: [...this.state.possession.currentFieldZones],
            activeAttackPattern: this.state.possession.activeAttackPattern,
            players: this.state.players.map((player) => ({
                id: player.id,
                teamSide: player.side,
                role: player.role,
                roleName: Position[player.role],
                playerName: player.player.info.name,
                playerNumber: player.player.info.number,
                x: this.round(player.x),
                y: this.round(player.y),
                stamina: this.round(player.stamina),
                foulsCommitted: player.foulsCommitted,
                foulsSuffered: player.foulsSuffered,
                yellowCards: player.yellowCards,
                redCard: player.redCard,
                injurySeverity: player.injurySeverity,
                currentIntent: {
                    ...player.currentIntent,
                    target: {
                        x: this.round(player.currentIntent.target.x),
                        y: this.round(player.currentIntent.target.y),
                    },
                },
                target: {
                    x: this.round(player.target.x),
                    y: this.round(player.target.y),
                },
            })),
            events,
        };
    }
    createEvent(type, player, secondaryPlayer, outcome, details = {}) {
        const teamSide = player?.side || this.state.possession.teamSide || undefined;
        const fieldZones = teamSide ? this.fieldZonesFor(teamSide, this.state.ball) : [];
        const activeShot = this.state.activeBallAction?.type === 'shot' ? this.state.activeBallAction : null;
        return {
            type,
            time: this.state.time,
            team: player?.team,
            teamSide,
            player: player?.player,
            playerId: player?.id,
            secondaryPlayer: secondaryPlayer?.player,
            secondaryPlayerId: secondaryPlayer?.id,
            position: {
                x: this.round(this.state.ball.x),
                y: this.round(this.state.ball.y),
            },
            score: { ...this.state.score },
            outcome,
            fieldZones,
            possession: this.possessionSnapshot(),
            activeAttackPattern: this.state.possession.activeAttackPattern,
            chanceQuality: details.chanceQuality ?? activeShot?.chanceQuality,
        };
    }
    replayWindowForGoal() {
        return {
            startTime: this.roundTime(Math.max(0, this.state.time - 12)),
            endTime: this.roundTime(this.state.time + 4),
        };
    }
    formationTargetsForRoles(roles, side, tactics, period) {
        const slots = this.formationSlots(side, tactics, period);
        // Profile roles run left to right. A dismissal leaves its own slot empty.
        return roles.map(role => {
            const index = (this.pitch.shapes?.[tactics.formation]?.roles??this.pitch.roles).indexOf(Position[role]);
            if (!slots[index]) throw Error('Role outside formation');
            return { ...slots[index].point };
        });
    }
    formationSlots(side, tactics, period) {
        const shape = this.parseFormation(tactics.formation);
        const slots = [
            {
                point: this.mirrorForSide(side, { x: this.pitch.keeper, y: this.pitch.width / 2 }, period),
                lineIndex: -1,
                lane: 0.5,
                goalkeeper: true,
            },
        ];
        const mentalityShift = this.mentalityShift(tactics.mentality);
        const defensiveLineShift = (tactics.defensiveLine - 50) * 0.16;
        const compactnessWidth = (tactics.compactness - 50) * 0.16;
        const lineStart = (22 + mentalityShift + defensiveLineShift) * this.pitch.length / 105;
        const lineEnd = (82 + mentalityShift + defensiveLineShift) * this.pitch.length / 105;
        shape.forEach((playerCount, lineIndex) => {
            const x = shape.length === 1
                ? (lineStart + lineEnd) / 2
                : lineStart + (lineEnd - lineStart) * (lineIndex / (shape.length - 1));
            const lineWidth = this.clamp(26 + tactics.width / 100 * 34 - compactnessWidth, 24, 62) * this.pitch.width / 68;
            const minY = this.pitch.width / 2 - lineWidth / 2;
            const gap = playerCount === 1 ? 0 : lineWidth / (playerCount - 1);
            for (let index = 0; index < playerCount; index += 1) {
                const lane = playerCount === 1 ? 0.5 : index / (playerCount - 1);
                slots.push({
                    point: this.mirrorForSide(side, {
                        x,
                        y: playerCount === 1 ? this.pitch.width / 2 : minY + gap * index,
                    }, period),
                    lineIndex,
                    lane,
                    goalkeeper: false,
                });
            }
        });
        return slots;
    }
    parseFormation(formation) {
        const shape = formation.split('-').map(Number);
        if ((formation !== this.pitch.formation && !Object.hasOwn(this.pitch.shapes??{},formation)) || shape.reduce((a, b) => a + b, 0) !== this.pitch.players - 1) {
            throw Error('Invalid formation');
        }
        return shape;
    }
    selectPassTarget(owner) {
        const direction = this.attackDirection(owner.side);
        const opponents = this.playersAgainst(owner.side);
        const line = this.offsideLineProgress(owner.side, owner);
        const maxTimingError = 1.5 * (1 - owner.attributes.decisions / 20);
        const pressure = this.pressureAround(owner);
        const tactics = this.tactics(owner.side);
        const tempo = tactics.tempo / 100;
        const directness = this.tacticalDirectness(tactics);
        const maxDistance = this.maxOpenPlayPassDistance(tactics);
        const progress = (owner.x - this.pitch.length / 2) * direction;
        const candidates = this.playersForSide(owner.side)
            .filter((player) => player !== owner)
            .map((player) => {
            const selectionRoll = this.random();
            // A close call can fool the passer, but the official uses the exact release position.
            const perceivedLine = line + Math.max(0, 2 * selectionRoll - 1) * maxTimingError;
            const eligible = player.x * direction <= perceivedLine;
            const distance = this.distance(owner, player);
            const forwardValue = (player.x - owner.x) * direction;
            const opponentDistance = Math.min(...opponents.map((opponent) => this.distance(opponent, player)));
            const supportLane = Math.abs(player.y - owner.y);
            const safeSupport = forwardValue > -10 && forwardValue < 12 && distance < 24;
            const resetOption = forwardValue < -2 && distance < 26;
            const route = this.passRoute(owner, player);
            const ambitiousPenalty = Math.max(0, forwardValue - 18) * (pressure > 0.25 || progress < 18 ? 0.65 : 0.18);
            const forwardWeight = pressure > 0.45 ? -0.12 : 0.08 + tempo * 0.12 + directness * 0.1;
            const distanceWeight = tactics.style === 'possession' ? 0.3 : 0.2 - directness * 0.04;
            const score = forwardValue * forwardWeight
                + opponentDistance * 0.48
                - distance * distanceWeight
                - supportLane * 0.04
                - ambitiousPenalty
                + this.passRouteSelectionBonus(route, owner, player)
                + this.styleRouteSelectionBonus(tactics, route, forwardValue, distance)
                + (safeSupport ? 7 : 0)
                + (resetOption && pressure > 0.22 ? 6 : 0)
                + selectionRoll * 4;
            return {
                player,
                distance,
                score,
                route,
                eligible,
            };
        })
            .filter((candidate) => {
                if (!candidate.eligible || candidate.distance <= 5 || candidate.distance >= maxDistance) return false;
                if (!this.liveDecisions || progress < this.pitch.length*.25) return true;
                const back = (owner.x-candidate.player.x)*direction;
                // Keep local outlets and longer emergency resets to a field player.
                return back <= Math.min(20,this.pitch.length*.4) ||
                    (pressure > .65 && candidate.player !== this.goalkeeperFor(owner.side) && back < this.pitch.length*.55);
            })
            .sort((a, b) => b.score - a.score);
        return candidates[0]?.player || null;
    }
    passRouteSelectionBonus(route, owner, target) {
        const zones = this.fieldZonesFor(owner.side, owner);
        const byline = zones.includes('byline');
        const finalThird = zones.includes('final_third');
        const pressure = this.pressureAround(owner);
        if (route === 'cutback') {
            return byline ? 18 : 10;
        }
        if (route === 'cross') {
            return finalThird ? 18 : 8;
        }
        if (route === 'through_ball') {
            return 12 + this.runnerSeparation(target) * 2;
        }
        if (route === 'switch_of_play') {
            return pressure < 0.3 ? 9 : 4;
        }
        if (route === 'overlap_pass' || route === 'underlap_pass') {
            return 11;
        }
        if (route === 'line_breaking_pass') {
            return 7;
        }
        if (route === 'wall_pass') {
            return 4;
        }
        return 0;
    }
    tacticalDirectness(tactics) {
        switch (tactics.style) {
            case 'direct':
                return 0.9;
            case 'counter':
                return 0.7;
            case 'high_press':
                return 0.35;
            case 'possession':
                return -0.35;
            case 'low_block':
                return -0.2;
            default:
                return 0;
        }
    }
    maxOpenPlayPassDistance(tactics) {
        switch (tactics.style) {
            case 'direct':
                return 44;
            case 'counter':
                return 40;
            case 'high_press':
                return 38;
            case 'possession':
                return 30;
            default:
                return 34;
        }
    }
    styleRouteSelectionBonus(tactics, route, forwardValue, distance) {
        let bonus = 0;
        if (tactics.style === 'possession') {
            if (['lateral_support', 'backward_reset', 'wall_pass', 'line_breaking_pass'].includes(route)) {
                bonus += 8;
            }
            if (distance < 18) {
                bonus += 4;
            }
            if (forwardValue > 18) {
                bonus -= 8;
            }
        }
        if (tactics.style === 'direct') {
            if (['progressive_pass', 'through_ball', 'cross'].includes(route)) {
                bonus += 10;
            }
            if (distance > 24) {
                bonus += 6;
            }
        }
        if (tactics.style === 'counter' && forwardValue > 10) {
            bonus += ['through_ball', 'progressive_pass', 'line_breaking_pass'].includes(route) ? 11 : 5;
        }
        if (tactics.style === 'low_block') {
            bonus += forwardValue > 12 ? 4 : 0;
            bonus += ['lateral_support', 'backward_reset'].includes(route) ? 5 : 0;
        }
        if (tactics.style === 'high_press' && forwardValue > 4) {
            bonus += ['through_ball', 'progressive_pass', 'cross'].includes(route) ? 7 : 3;
        }
        if (tactics.focus === 'wide') {
            bonus += ['cross', 'switch_of_play', 'overlap_pass'].includes(route) ? 8 : 0;
            bonus -= ['line_breaking_pass', 'wall_pass'].includes(route) ? 2 : 0;
        }
        if (tactics.focus === 'central') {
            bonus += ['line_breaking_pass', 'wall_pass', 'through_ball', 'cutback', 'underlap_pass'].includes(route) ? 8 : 0;
            bonus -= route === 'cross' ? 5 : 0;
        }
        return bonus;
    }
    passTargetPoint(owner, target, route, passSpeed) {
        const distance = this.distance(owner, target);
        const arrivalSeconds = distance / passSpeed;
        // The runner can break beyond the defensive line once the ball leaves the passer.
        const targetIntent = route === 'through_ball'
            ? { x: target.x + this.attackDirection(owner.side) * 12, y: target.currentIntent.target.y }
            : target.currentIntent.target;
        const leadDistance = this.playerSpeed(target) * arrivalSeconds * (route === 'through_ball' ? 0.85 : 0.62);
        const point = ['through_ball', 'cross', 'cutback', 'overlap_pass', 'underlap_pass'].includes(route)
            ? this.pointTowards(target, targetIntent, leadDistance)
            : this.pointTowards(target, targetIntent, Math.min(leadDistance, 3));
        return this.clampPassTarget(point);
    }
    passTargetKind(route, distance, tactics) {
        if (route === 'through_ball') {
            return 'space';
        }
        if (['direct', 'counter'].includes(tactics.style) && distance > 26) {
            return 'contest';
        }
        if (route === 'cutback' || route === 'overlap_pass' || route === 'underlap_pass') {
            return 'space';
        }
        if (route === 'cross' || distance > 32) {
            return 'contest';
        }
        return 'feet';
    }
    passSpeed(route, distance) {
        if (route === 'cross') {
            return 16;
        }
        if (route === 'through_ball' || route === 'cutback') {
            return 16;
        }
        if (route === 'switch_of_play') {
            return 18;
        }
        return distance > 24 ? 14 : 10;
    }
    passMissDistance(distance, route) {
        const routeRisk = ['through_ball', 'cross', 'cutback', 'switch_of_play'].includes(route) ? 3 : 0;
        return this.clamp(3.5 + distance * 0.12 + routeRisk, 4.5, 11);
    }
    receiveDifficulty(owner, target, distance, pressure, route, targetKind) {
        const targetPressure = this.pressureAround(target);
        const routeRisk = targetKind === 'contest' ? 0.26 : targetKind === 'space' ? 0.14 : 0.04;
        const bodyAngleCost = Math.abs(target.y - owner.y) / this.pitch.width * 0.16;
        const tactics = this.tactics(owner.side);
        const directRisk = ['direct', 'counter'].includes(tactics.style) && (distance > 28 || targetKind === 'contest') ? 0.08 : 0;
        const possessionHelp = tactics.style === 'possession' && distance < 20 && targetKind === 'feet' ? 0.04 : 0;
        return this.clamp(distance / 70
            + pressure * 0.22
            + targetPressure * 0.24
            + routeRisk
            + bodyAngleCost
            + directRisk
            - owner.attributes.passing / 20 * 0.08
            - possessionHelp, 0.08, 0.88);
    }
    passRoute(owner, target) {
        const direction = this.attackDirection(owner.side);
        const forwardValue = (target.x - owner.x) * direction;
        const lateralDistance = Math.abs(target.y - owner.y);
        const ownerProgress = (owner.x - this.pitch.length / 2) * direction;
        const ownerZones = this.fieldZonesFor(owner.side, owner);
        const targetZones = this.fieldZonesFor(owner.side, target);
        const ownerWide = this.hasWideZone(ownerZones);
        const targetCentral = targetZones.includes('central_lane') || targetZones.includes('half_space_left') || targetZones.includes('half_space_right');
        const pressure = this.pressureAround(owner);
        if (lateralDistance > 30 && Math.abs(forwardValue) < 12 && pressure < 0.45) {
            return 'switch_of_play';
        }
        if (ownerZones.includes('byline') && targetCentral && forwardValue < 8 && (!this.liveDecisions || forwardValue >= -this.pitch.boxDepth)) {
            return 'cutback';
        }
        if (forwardValue < -4) {
            return 'backward_reset';
        }
        if (target.currentIntent.type === 'overlap' && ownerWide && forwardValue >= -2) {
            return 'overlap_pass';
        }
        if (target.currentIntent.type === 'underlap' && ownerWide && forwardValue >= -2) {
            return 'underlap_pass';
        }
        if (ownerWide && targetZones.includes('box') && ownerProgress > 24) {
            return 'cross';
        }
        if (ownerWide && targetCentral && forwardValue > 4 && ownerProgress > 20) {
            return 'cross';
        }
        if (forwardValue > 10 && this.canPlayThroughBall(owner, target)) {
            return 'through_ball';
        }
        if (forwardValue > 12 && targetCentral && ownerProgress > -8) {
            return 'line_breaking_pass';
        }
        if (forwardValue > 0 && forwardValue <= 12 && this.distance(owner, target) < 16 && pressure < 0.35) {
            return 'wall_pass';
        }
        if (Math.abs(forwardValue) <= 6) {
            return 'lateral_support';
        }
        return 'progressive_pass';
    }
    canPlayThroughBall(owner, target) {
        if (target.currentIntent.type !== 'make_forward_run') {
            return false;
        }
        if (!attackPositions.includes(target.role)) {
            return false;
        }
        const direction = this.attackDirection(owner.side);
        const goal = this.goalCenterAgainst(owner.side);
        const ownerProgress = (owner.x - this.pitch.length / 2) * direction;
        if (ownerProgress < -4 || Math.abs(goal.x - target.x) < 10 || this.pressureAround(owner) > 0.5) {
            return false;
        }
        const speed = this.passSpeed('through_ball', this.distance(owner, target));
        const lead = this.passTargetPoint(owner, target, 'through_ball', speed);
        return (!this.pitch.offside || lead.x * direction > this.offsideLineProgress(owner.side, owner))
            && this.runnerSeparation(target) > 2
            && this.passingLanePressure(owner, lead) < 0.55;
    }
    runnerSeparation(player) {
        const defender = this.nearestOpponent(player.side, player);
        if (!defender) {
            return 4;
        }
        return Math.min(5, this.distance(player, defender));
    }
    passingLanePressure(from, to) {
        const nearestLaneDefender = this.playersAgainst(from.side)
            .map((player) => this.distanceToSegment(player, from, to))
            .sort((a, b) => a - b)[0] ?? 20;
        return this.clamp(1 - nearestLaneDefender / 7, 0, 1);
    }
    shotRoute(player, distanceToGoal) {
        const context = this.state.possession;
        const previousPassRoute = context.lastSuccessfulPassRoute || context.lastPassRoute;
        if (context.lastRecoveryType === 'rebound') {
            return 'rebound';
        }
        if (context.lastRecoveryType === 'second_ball') {
            return 'second_ball';
        }
        if (context.setPieceOrigin && (context.passCount <= 2 || defencePositions.includes(player.role))) {
            return 'set_piece';
        }
        if (previousPassRoute === 'through_ball') {
            return 'through_ball';
        }
        if (previousPassRoute === 'cutback') {
            return 'cutback';
        }
        if (previousPassRoute === 'cross') {
            return 'cross';
        }
        if (player.currentIntent.type === 'attack_box' || (midfieldPositions.includes(player.role) && distanceToGoal < 20)) {
            return 'late_midfield_run';
        }
        if (distanceToGoal > 24) {
            return 'long_shot';
        }
        if (['line_breaking_pass', 'wall_pass', 'overlap_pass', 'underlap_pass', 'short_corner', 'indirect_free_kick'].includes(previousPassRoute || '')) {
            return 'central_combination';
        }
        if (this.isWideAttacker(player) && Math.abs(player.y - this.pitch.width / 2) > 12) {
            return 'dribble_cut_inside';
        }
        return 'central_combination';
    }
    selectRestartTaker(restart) {
        const players = this.playersForSide(restart.teamSide);
        if (restart.phase === 'goal_kick') {
            return this.goalkeeperFor(restart.teamSide) || players[0];
        }
        if (restart.phase === 'corner') {
            return players
                .filter((player) => player.role !== Position.GK)
                .slice()
                .sort((a, b) => {
                const aScore = a.attributes.corners + a.attributes.crossing - this.distance(a, restart.position) * 0.15;
                const bScore = b.attributes.corners + b.attributes.crossing - this.distance(b, restart.position) * 0.15;
                return bScore - aScore;
            })[0] || players[0];
        }
        if (restart.phase === 'free_kick') {
            return players
                .filter((player) => player.role !== Position.GK)
                .slice()
                .sort((a, b) => {
                const aScore = a.attributes.freeKickTaking + a.attributes.technique - this.distance(a, restart.position) * 0.1;
                const bScore = b.attributes.freeKickTaking + b.attributes.technique - this.distance(b, restart.position) * 0.1;
                return bScore - aScore;
            })[0] || players[0];
        }
        if (restart.phase === 'penalty') {
            return players
                .filter((player) => player.role !== Position.GK)
                .slice()
                .sort((a, b) => {
                const aScore = a.attributes.penaltyTaking + a.attributes.finishing + a.attributes.composure;
                const bScore = b.attributes.penaltyTaking + b.attributes.finishing + b.attributes.composure;
                return bScore - aScore;
            })[0] || players[0];
        }
        return players
            .filter((player) => player.role !== Position.GK)
            .slice()
            .sort((a, b) => this.distance(a, restart.position) - this.distance(b, restart.position))[0] || players[0];
    }
    selectThrowInTarget(side, taker, excludedPlayerIds = new Set()) {
        return this.playersForSide(side)
            .filter((player) => player !== taker && player.role !== Position.GK && !excludedPlayerIds.has(player.id))
            .slice()
            .sort((a, b) => {
            const aScore = this.distance(a, taker) + Math.abs(a.y - taker.y) * 0.4;
            const bScore = this.distance(b, taker) + Math.abs(b.y - taker.y) * 0.4;
            return aScore - bScore;
        })[0] || null;
    }
    selectBoxTarget(side, taker, excludedPlayerIds = new Set()) {
        const goal = this.goalCenterAgainst(side);
        return this.playersForSide(side)
            .filter((player) => player !== taker && player.role !== Position.GK && !excludedPlayerIds.has(player.id))
            .slice()
            .sort((a, b) => {
            const aSetPieceBonus = this.state.restart?.phase === 'corner' && defencePositions.includes(a.role) ? 8 : 0;
            const bSetPieceBonus = this.state.restart?.phase === 'corner' && defencePositions.includes(b.role) ? 8 : 0;
            const aScore = a.attributes.heading + a.attributes.jumpingReach + aSetPieceBonus - this.distance(a, goal) * 0.2;
            const bScore = b.attributes.heading + b.attributes.jumpingReach + bSetPieceBonus - this.distance(b, goal) * 0.2;
            return bScore - aScore;
        })[0] || null;
    }
    selectShortGoalKickTarget(side, taker) {
        return this.playersForSide(side)
            .filter((player) => player !== taker && defencePositions.includes(player.role))
            .slice()
            .sort((a, b) => this.distance(a, taker) - this.distance(b, taker))[0] || null;
    }
    selectLongGoalKickTarget(side, taker) {
        const direction = this.attackDirection(side);
        return this.playersForSide(side)
            .filter((player) => player !== taker && player.role !== Position.GK)
            .slice()
            .sort((a, b) => (b.x - a.x) * direction)[0] || null;
    }
    safeRestartTarget(side, position, distance) {
        const direction = this.attackDirection(side);
        return this.clampPoint({
            x: position.x + direction * distance,
            y: this.pitch.width / 2 + (position.y - this.pitch.width / 2) * 0.4,
        });
    }
    cornerTargetPoint(side, outcome) {
        const goal = this.goalCenterAgainst(side);
        const direction = this.attackDirection(side);
        const x = goal.x - direction * (outcome === 'short_corner' ? 16 : 8) * this.pitch.length / 105;
        const yOffset = outcome === 'near_post' ? -this.pitch.goalWidth / 2 : outcome === 'far_post' ? this.pitch.goalWidth / 2 : 0;
        return {
            x,
            y: this.pitch.width / 2 + yOffset,
        };
    }
    supportTarget(player, ballOwner) {
        const direction = this.attackDirection(player.side);
        const laneOffset = player.y < ballOwner.y ? -5 : 5;
        return this.clampPoint({
            x: player.target.x + direction * 5,
            y: player.target.y + laneOffset,
        });
    }
    overlapTarget(player, ballOwner) {
        const direction = this.attackDirection(player.side);
        const outsideLane = player.y < this.pitch.width / 2 ? 5 : this.pitch.width - 5;
        return this.clampPoint({
            x: Math.max(player.target.x * direction, ballOwner.x * direction + 12) * direction,
            y: outsideLane,
        });
    }
    underlapTarget(player, ballOwner) {
        const direction = this.attackDirection(player.side);
        return this.clampPoint({
            x: Math.max(player.x * direction, ballOwner.x * direction + 8) * direction,
            y: ballOwner.y + (player.target.y - ballOwner.y) * 0.55,
        });
    }
    boxEntryTarget(side, player) {
        const goal = this.goalCenterAgainst(side);
        const direction = this.attackDirection(side);
        return this.clampPoint({
            x: goal.x - direction * this.pitch.boxDepth * .9,
            y: this.pitch.width / 2 + (player.target.y - this.pitch.width / 2) * 0.5,
        });
    }
    forwardRunTarget(player, ballOwner) {
        const direction = this.attackDirection(player.side);
        const line = this.offsideLineProgress(player.side, ballOwner);
        const cushion = ballOwner.actionCooldown > 0 ? 2 : 0.5;
        const runProgress = Math.min(player.x * direction + 16, line - cushion);
        return this.clampPoint({
            x: runProgress * direction,
            y: (player.target.y + this.pitch.width) / 3,
        });
    }
    driftWideTarget(player) {
        const wideY = player.y < this.pitch.width / 2 ? 8 : this.pitch.width - 8;
        return this.clampPoint({
            x: player.target.x,
            y: wideY,
        });
    }
    betweenLinesTarget(player) {
        const direction = this.attackDirection(player.side);
        return this.clampPoint({
            x: player.target.x - direction * 5,
            y: player.target.y,
        });
    }
    trackRunnerTarget(player, ballOwner) {
        const direction = this.attackDirection(ballOwner.side);
        return this.clampPoint({
            x: ballOwner.x + direction * 4,
            y: (player.target.y + ballOwner.y) / 2,
        });
    }
    coverLaneTarget(player, ballOwner) {
        return this.clampPoint({
            x: (player.target.x + ballOwner.x) / 2,
            y: (player.target.y + ballOwner.y) / 2,
        });
    }
    isWideDefender(player) {
        return [Position.LB, Position.RB, Position.LWB, Position.RWB].includes(player.role);
    }
    isWideAttacker(player) {
        return [Position.LM, Position.RM, Position.LW, Position.RW, Position.LF, Position.RF].includes(player.role);
    }
    isWideCarrier(player) {
        return this.hasWideZone(this.fieldZonesFor(player.side, player));
    }
    hasOverlappingSupport(player) {
        const direction = this.attackDirection(player.side);
        return this.playersForSide(player.side).some((teammate) => {
            if (!this.isWideDefender(teammate)) {
                return false;
            }
            const isAhead = teammate.x * direction > player.x * direction - 2;
            return isAhead && this.distance(teammate, player) < 18;
        });
    }
    cleanFinish(player) {
        const goal = this.goalCenterAgainst(player.side);
        const depth = Math.abs(goal.x - player.x);
        const offset = Math.abs(goal.y - player.y);
        if (player === this.goalkeeperFor(player.side) || depth < .4 ||
            depth > Math.min(9,this.pitch.boxDepth) || offset > this.pitch.goalWidth / 2 + depth * .25) return false;
        // At least one inside-post line must be clear, including keeper reach.
        const keeper = this.goalkeeperFor(this.oppositeSide(player.side));
        return [-.35,0,.35].some(k => {
            const dx = goal.x-player.x, dy = goal.y + k*this.pitch.goalWidth-player.y;
            return !this.playersAgainst(player.side).some(q => {
                const t = ((q.x-player.x)*dx+(q.y-player.y)*dy)/(dx*dx+dy*dy);
                return t > 0 && t <= 1 && Math.hypot(q.x-player.x-t*dx,q.y-player.y-t*dy) <
                    (q === keeper ? 1.25 : .9);
            });
        });
    }
    shootingIntentChance(player, distanceToGoal) {
        if (this.liveDecisions && this.cleanFinish(player)) {
            const pressure = this.pressureAround(player);
            return .5 * (1 - .86 * pressure * pressure);
        }
        const finishing = player.attributes.finishing / 20;
        const longShots = player.attributes.longShots / 20;
        const composure = player.attributes.composure / 20;
        const pressure = this.pressureAround(player);
        const goal = this.goalCenterAgainst(player.side);
        const depth = Math.abs(goal.x - player.x);
        const outsidePost = Math.max(0, Math.abs(player.y - goal.y) - this.pitch.goalWidth / 2);
        const anglePenalty = outsidePost / Math.max(distanceToGoal, 1);
        const clearLook = depth < 14 && outsidePost < 3 && pressure < 0.5;
        const supportOptions = this.playersForSide(player.side)
            .filter((candidate) => candidate !== player && this.distance(candidate, player) < 18)
            .length;
        const distanceChance = distanceToGoal < 12
            ? 0.016
            : distanceToGoal < 18
                ? 0.013
                : distanceToGoal < 24
                    ? 0.005
                    : 0.001;
        const longShotBoost = distanceToGoal > 24 ? longShots * 0.0012 : 0;
        const mentalityBoost = this.tactics(player.side).mentality === 'attacking' ? 0.002 : this.tactics(player.side).mentality === 'defensive' ? -0.003 : 0;
        const supportPatience = supportOptions >= 2 && distanceToGoal > 12 ? 0.009 : 0;
        return this.clamp(distanceChance
            + finishing * 0.006
            + composure * 0.004
            + longShotBoost
            + mentalityBoost
            - pressure * 0.016
            + (clearLook ? 0.025 : 0)
            - anglePenalty * 0.035
            - supportPatience, 0.003, distanceToGoal > 24 ? 0.004 : 0.045);
    }
    stylePassFrequencyBonus(style) {
        switch (style) {
            case 'possession':
                return 0.12;
            case 'direct':
                return -0.02;
            case 'counter':
                return -0.01;
            case 'low_block':
                return -0.02;
            case 'high_press':
                return 0.03;
            default:
                return 0;
        }
    }
    passQuality(player, passDistance, pressure) {
        const passing = player.attributes.passing / 20;
        const technique = player.attributes.technique / 20;
        const decisions = this.identity ? (passing+technique)/2 : player.attributes.decisions / 20;
        const distancePenalty = passDistance / 155;
        const tactics = this.tactics(player.side);
        const styleModifier = tactics.style === 'possession' && passDistance < 22
            ? 0.05
            : ['direct', 'counter'].includes(tactics.style) && passDistance > 24
                ? -0.08
                : 0;
        return this.clamp(0.66
            + passing * 0.16
            + technique * 0.11
            + decisions * 0.1
            + styleModifier
            - pressure * 0.12
            - distancePenalty
            - player.injuryPerformancePenalty * 0.16, 0.46, 0.96);
    }
    shotQuality(player, distanceToGoal, route) {
        const finishing = player.attributes.finishing / 20;
        const longShots = player.attributes.longShots / 20;
        const technique = player.attributes.technique / 20;
        const composure = player.attributes.composure / 20;
        const pressure = this.pressureAround(player);
        const goal = this.goalCenterAgainst(player.side);
        const goalkeeper = this.goalkeeperFor(this.oppositeSide(player.side));
        // Project the goal mouth perpendicular to the shooting direction.
        const frontal=Math.abs(goal.x-player.x)/Math.max(.01,distanceToGoal);
        const anglePenalty = this.contactGeometry ? (1-frontal)*.35 : this.clamp(Math.abs(player.y - goal.y) / (this.pitch.width / 2), 0, 1) * 0.18;
        const distancePenalty = distanceToGoal / 62;
        const rangeSkill = distanceToGoal > 24 ? longShots * 0.12 : finishing * 0.08;
        const goalkeeperPosition = goalkeeper
            ? this.clamp(this.distance(goalkeeper, goal) / 18, 0, 1) * 0.04
            : 0.02;
        const routeBoost = this.shotRouteQualityBoost(route);
        const defensiveModifier = this.defensiveShotQualityModifier(player.side, player, route);
        return this.clamp(0.32
            + finishing * 0.17
            + rangeSkill
            + technique * 0.14
            + composure * 0.13
            + routeBoost
            + defensiveModifier
            + goalkeeperPosition
            - pressure * 0.18
            - distancePenalty
            - anglePenalty
            - player.injuryPerformancePenalty * 0.2, 0.08, 0.92);
    }
    shotRouteQualityBoost(route) {
        switch (route) {
            case 'cutback':
                return 0.16;
            case 'rebound':
                return 0.13;
            case 'through_ball':
                return 0.1;
            case 'cross':
                return 0.06;
            case 'late_midfield_run':
                return 0.06;
            case 'second_ball':
                return 0.04;
            case 'set_piece':
                return 0.03;
            case 'long_shot':
                return -0.08;
            case 'dribble_cut_inside':
                return -0.02;
            default:
                return 0;
        }
    }
    defensiveShotQualityModifier(attackingSide, point, route) {
        const defendingTactics = this.tactics(this.oppositeSide(attackingSide));
        const zones = this.fieldZonesFor(attackingSide, point);
        let modifier = 0;
        if (zones.includes('final_third')) {
            modifier -= Math.max(0, defendingTactics.compactness - 50) / 100 * 0.06;
        }
        if (zones.includes('box')) {
            modifier -= Math.max(0, defendingTactics.compactness - 50) / 100 * 0.08;
            modifier -= Math.max(0, 50 - defendingTactics.defensiveLine) / 100 * 0.05;
        }
        if (defendingTactics.style === 'low_block' && zones.includes('final_third')) {
            modifier -= 0.05;
        }
        if (defendingTactics.defensiveLine > 65 && route === 'through_ball') {
            modifier += 0.08;
        }
        if (defendingTactics.compactness > 65 && ['cutback', 'central_combination', 'late_midfield_run'].includes(route)) {
            modifier -= 0.04;
        }
        if (defendingTactics.focus === 'wide' && route === 'cross') {
            modifier -= 0.04;
        }
        return modifier;
    }
    pressureAround(player) {
        const nearest = this.nearestOpponent(player.side, player);
        if (!nearest) {
            return 0;
        }
        return this.clamp(1 - this.distance(player, nearest) / 9 + this.defensiveSystemPressure(player), 0, 1);
    }
    defensiveSystemPressure(player) {
        const defendingTactics = this.tactics(this.oppositeSide(player.side));
        const zones = this.fieldZonesFor(player.side, player);
        let pressure = 0;
        if (zones.includes('final_third')) {
            pressure += Math.max(0, defendingTactics.compactness - 50) / 100 * 0.1;
        }
        if (zones.includes('box')) {
            pressure += Math.max(0, 50 - defendingTactics.defensiveLine) / 100 * 0.08;
        }
        if (defendingTactics.style === 'low_block' && zones.includes('final_third')) {
            pressure += 0.06;
        }
        if (defendingTactics.focus === 'wide' && this.hasWideZone(zones)) {
            pressure += 0.04;
        }
        if (defendingTactics.focus === 'central' && zones.includes('central_lane')) {
            pressure += 0.04;
        }
        return pressure;
    }
    interceptionChance(player, action) {
        const anticipation = player.attributes.anticipation / 20;
        const positioning = player.attributes.positioning / 20;
        const passWeakness = 1 - action.quality;
        return this.clamp(0.08 + anticipation * 0.18 + positioning * 0.14 + passWeakness * 0.35, 0.08, 0.72);
    }
    playerSpeed(player) {
        const pace = player.attributes.pace / 20;
        const acceleration = player.attributes.acceleration / 20;
        const stamina = this.clamp(player.stamina / 100, 0.55, 1);
        const intenseIntents = ['press', 'recover', 'attack_second_ball', 'receive_pass', 'overlap', 'attack_box', 'make_forward_run', 'track_runner'];
        const speedMultiplier = player.currentIntent.type === 'dribble'
            ? 0.75
            : intenseIntents.includes(player.currentIntent.type) ? 1.12 : 1;
        const injuryMultiplier = 1 - player.injuryPerformancePenalty;
        return (3.2 + pace * 2.4 + acceleration * 1.2) * stamina * speedMultiplier * injuryMultiplier;
    }
    updateStamina(player) {
        const intenseIntents = ['press', 'recover', 'attack_second_ball', 'receive_pass', 'dribble', 'overlap', 'attack_box', 'make_forward_run', 'track_runner'];
        const tactics = this.tactics(player.side);
        const intenseDrain = intenseIntents.includes(player.currentIntent.type) ? 0.01 : 0.004;
        const pressDrain = player.currentIntent.type === 'press' ? tactics.press / 100 * 0.008 : 0;
        const tempoDrain = intenseIntents.includes(player.currentIntent.type) ? tactics.tempo / 100 * 0.003 : 0;
        const styleDrain = tactics.style === 'high_press' && player.currentIntent.type === 'press' ? 0.004 : 0;
        const extraDrain = intenseDrain + pressDrain + tempoDrain + styleDrain;
        player.stamina = this.clamp(player.stamina - (0.005 + extraDrain) * this.tickSeconds * (this.identity ? 1+(13-player.attributes.stamina)/32 : 1), 35, 100);
    }
    velocityTowards(from, to, speed) {
        const dx = to.x - from.x;
        const dy = to.y - from.y;
        const distance = Math.hypot(dx, dy) || 1;
        return {
            x: dx / distance * speed,
            y: dy / distance * speed,
        };
    }
    moveTowards(player, target, maxDistance) {
        const dx = target.x - player.x;
        const dy = target.y - player.y;
        const distance = Math.hypot(dx, dy);
        if (distance <= maxDistance || distance === 0) {
            player.x = target.x;
            player.y = target.y;
            return;
        }
        player.x += dx / distance * maxDistance;
        player.y += dy / distance * maxDistance;
    }
    pointTowards(from, to, maxDistance) {
        const dx = to.x - from.x;
        const dy = to.y - from.y;
        const distance = Math.hypot(dx, dy);
        if (distance <= maxDistance || distance === 0) {
            return { x: to.x, y: to.y };
        }
        return {
            x: from.x + dx / distance * maxDistance,
            y: from.y + dy / distance * maxDistance,
        };
    }
    playerById(id) {
        return this.state.players.find((player) => player.id === id);
    }
    playersForSide(side) {
        return this.state.players.filter((player) => player.side === side);
    }
    playersAgainst(side) {
        return this.state.players.filter((player) => player.side !== side);
    }
    offsideCandidateIds(side, ballPosition, restartType, sourcePlayerId) {
        if (restartType && ['goal_kick', 'throw_in', 'corner'].includes(restartType)) {
            return [];
        }
        const direction = this.attackDirection(side);
        const line = this.offsideLineProgress(side, ballPosition);
        return this.playersForSide(side)
            .filter((player) => player.id !== sourcePlayerId && player.x * direction > line)
            .map((player) => player.id);
    }
    offsideLineProgress(side, ballPosition) {
        if (!this.pitch.offside)
            return Infinity;
        const direction = this.attackDirection(side);
        const secondLastOpponent = this.playersAgainst(side)
            .map((player) => player.x * direction)
            .sort((a, b) => b - a)[1] ?? Infinity;
        return Math.max(this.pitch.length / 2 * direction, ballPosition.x * direction, secondLastOpponent);
    }
    closestPlayerTo(side, point) {
        return this.playersForSide(side)
            .slice()
            .sort((a, b) => this.distance(a, point) - this.distance(b, point))[0] || null;
    }
    closestPlayer(point) {
        return this.state.players
            .slice()
            .sort((a, b) => this.distance(a, point) - this.distance(b, point))[0] || null;
    }
    nearestOpponent(side, point) {
        return this.playersAgainst(side)
            .slice()
            .sort((a, b) => this.distance(a, point) - this.distance(b, point))[0] || null;
    }
    goalkeeperFor(side) {
        return this.playersForSide(side).find((player) => player.role === Position.GK) || this.playersForSide(side)[0] || null;
    }
    tactics(side) {
        return this.state.tactics[side];
    }
    activePeriod() {
        return this.state?.period === 1 ? 1 : 2;
    }
    attackDirection(side) {
        return this.attackDirectionForPeriod(side, this.activePeriod());
    }
    attackDirectionForPeriod(side, period) {
        const firstHalfDirection = side === 'home' ? 1 : -1;
        if (period === 1) {
            return firstHalfDirection;
        }
        return firstHalfDirection === 1 ? -1 : 1;
    }
    oppositeSide(side) {
        return side === 'home' ? 'away' : 'home';
    }
    goalCenterAgainst(side) {
        const direction = this.attackDirection(side);
        return {
            x: direction > 0 ? this.pitch.length : 0,
            y: this.pitch.width / 2,
        };
    }
    attackingSideForGoalLine(goalLineX) {
        return ['home', 'away']
            .find((side) => this.goalCenterAgainst(side).x === goalLineX) || 'home';
    }
    goalKickPosition(side) {
        const direction = this.attackDirection(side);
        return {
            x: direction > 0 ? this.pitch.goalKick : this.pitch.length - this.pitch.goalKick,
            y: this.pitch.width / 2,
        };
    }
    fieldZonesFor(side, point) {
        const attackingX = this.attackDirection(side) > 0 ? point.x : this.pitch.length - point.x;
        const attackingY = this.attackDirection(side) > 0 ? point.y : this.pitch.width - point.y;
        const zones = [];
        if (attackingX < this.pitch.length / 3) {
            zones.push('defensive_third');
        }
        else if (attackingX < this.pitch.length * 2 / 3) {
            zones.push('middle_third');
        }
        else {
            zones.push('attacking_third', 'final_third');
        }
        if (attackingY < this.pitch.width * 0.2) {
            zones.push('wide_left');
        }
        else if (attackingY < this.pitch.width * 0.4) {
            zones.push('half_space_left');
        }
        else if (attackingY <= this.pitch.width * 0.6) {
            zones.push('central_lane');
        }
        else if (attackingY <= this.pitch.width * 0.8) {
            zones.push('half_space_right');
        }
        else {
            zones.push('wide_right');
        }
        if (attackingX >= this.pitch.length - this.pitch.boxDepth && Math.abs(attackingY - this.pitch.width / 2) <= this.pitch.boxWidth / 2) {
            zones.push('box');
        }
        if (attackingX >= this.pitch.length - 7) {
            zones.push('byline');
        }
        return zones;
    }
    progressionZone(zones) {
        if (zones.includes('final_third')) {
            return 'final_third';
        }
        if (zones.includes('attacking_third')) {
            return 'attacking_third';
        }
        if (zones.includes('middle_third')) {
            return 'middle_third';
        }
        if (zones.includes('defensive_third')) {
            return 'defensive_third';
        }
        return null;
    }
    hasWideZone(zones) {
        return zones.includes('wide_left') || zones.includes('wide_right');
    }
    routeLedAttackPattern(pattern) {
        return [
            'switch_of_play',
            'overlap',
            'underlap',
            'through_ball',
            'cross',
            'cutback',
            'late_run',
            'rebound',
            'second_ball',
            'set_piece',
            'central_combination',
            'defensive_transition',
        ].includes(pattern);
    }
    attackPatternFromZones(zones) {
        if (zones.includes('box') || zones.includes('final_third')) {
            return this.hasWideZone(zones) || zones.includes('byline') ? 'wide_overload' : 'final_third_probe';
        }
        if (zones.includes('middle_third')) {
            return 'midfield_progression';
        }
        if (zones.includes('defensive_third')) {
            return 'patient_buildup';
        }
        return 'none';
    }
    attackPatternFromPassRoute(route) {
        if (route === 'switch_of_play') {
            return 'switch_of_play';
        }
        if (route === 'overlap_pass') {
            return 'overlap';
        }
        if (route === 'underlap_pass') {
            return 'underlap';
        }
        if (route === 'through_ball') {
            return 'through_ball';
        }
        if (route === 'cross') {
            return 'cross';
        }
        if (route === 'cutback') {
            return 'cutback';
        }
        if (['line_breaking_pass', 'wall_pass', 'progressive_pass'].includes(route)) {
            return 'central_combination';
        }
        return this.attackPatternFromZones(this.state.possession.currentFieldZones);
    }
    attackPatternFromShotRoute(route) {
        if (['through_ball', 'cross', 'cutback', 'rebound', 'second_ball'].includes(route)) {
            return route;
        }
        if (route === 'late_midfield_run') {
            return 'late_run';
        }
        if (route === 'set_piece') {
            return 'set_piece';
        }
        return 'central_combination';
    }
    registerTouch(player) {
        if (!player) {
            return;
        }
        if (this.state.possession.teamSide !== player.side) {
            this.startPossession(player.side, this.state.phase);
        }
        this.state.ball.lastTouchSide = player.side;
        this.state.ball.lastTouchPlayerId = player.id;
        this.recordPossessionPosition(player.side, this.state.ball);
    }
    mirrorForSide(side, point, period) {
        if (this.attackDirectionForPeriod(side, period) > 0) {
            return point;
        }
        return {
            x: this.pitch.length - point.x,
            y: this.pitch.width - point.y,
        };
    }
    mentalityShift(mentality) {
        if (mentality === 'attacking') {
            return 6;
        }
        if (mentality === 'defensive') {
            return -6;
        }
        return 0;
    }
    randomPoint(min, max) {
        const distance = min + this.random() * (max - min);
        const angle = this.random() * Math.PI * 2;
        return {
            x: Math.cos(angle) * distance,
            y: Math.sin(angle) * distance,
        };
    }
    ballIsSlow() {
        return Math.hypot(this.state.ball.velocity.x, this.state.ball.velocity.y) < 2.5;
    }
    ballOutsidePitch() {
        return this.state.ball.x < 0
            || this.state.ball.x > this.pitch.length
            || this.state.ball.y < 0
            || this.state.ball.y > this.pitch.width;
    }
    distance(a, b) {
        return Math.hypot(a.x - b.x, a.y - b.y);
    }
    distanceToSegment(point, start, end) {
        const segmentLengthSquared = (end.x - start.x) ** 2 + (end.y - start.y) ** 2;
        if (segmentLengthSquared === 0) {
            return this.distance(point, start);
        }
        const progress = this.clamp(((point.x - start.x) * (end.x - start.x) + (point.y - start.y) * (end.y - start.y)) / segmentLengthSquared, 0, 1);
        return this.distance(point, {
            x: start.x + (end.x - start.x) * progress,
            y: start.y + (end.y - start.y) * progress,
        });
    }
    clampPoint(point) {
        return {
            x: this.clamp(point.x, 0, this.pitch.length),
            y: this.clamp(point.y, 0, this.pitch.width),
        };
    }
    clampPassTarget(point) {
        return {
            x: this.clamp(point.x, 2, this.pitch.length - 2),
            y: this.clamp(point.y, 2, this.pitch.width - 2),
        };
    }
    clamp(value, min, max) {
        return Math.max(min, Math.min(max, value));
    }
    round(value) {
        return Math.round(value * 100) / 100;
    }
    roundTime(value) {
        return Math.round(value * 1000) / 1000;
    }
}

// No skeleton: integrate unknown lateral plant offset over a 50 cm stance.
// Approximate radii: 11 cm ball + 6 cm shin. No extra random draw.
export function legCoverage(gap,height){
    if(height>.65)return 0;
    return Math.max(0,Math.min(.25,gap+.17)-Math.max(-.25,gap-.17))/.5;
}
