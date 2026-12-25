// Tobias Bleckert, MIT (see LICENSE). MasaPort adaptation of 265cbb964ce3013edb0a15e7c67a9d36b8724250
import { Position } from './Position.mjs';
export default class Player {
    info;
    biometrics;
    attributes;
    position;
    constructor(info, biometrics, attributes, position) {
        this.info = info;
        this.biometrics = biometrics;
        this.attributes = attributes;
        this.position = position;
    }
    ratingAverage() {
        const rating = this.rating();
        return Object.values(rating).reduce((a, b) => a + b) / Object.values(rating).length;
    }
    rating() {
        if (this.position === Position.GK) {
            return {
                diving: this.attributesAverage(this.attributes.agility, this.attributes.balance, this.attributes.naturalFitness, this.attributes.strength),
                hands: this.attributesAverage(this.attributes.agility, this.attributes.balance, this.attributes.naturalFitness, this.attributes.handling, this.attributes.aerialReach),
                kicking: this.attributesAverage(this.attributes.agility, this.attributes.balance, this.attributes.naturalFitness, this.attributes.strength, this.attributes.longShots),
                reflexes: this.attributesAverage(this.attributes.agility, this.attributes.balance, this.attributes.naturalFitness, this.attributes.strength, this.attributes.reflexes),
                speed: this.attributesAverage(this.attributes.agility, this.attributes.balance, this.attributes.naturalFitness, this.attributes.strength, this.attributes.pace, this.attributes.acceleration),
                positioning: this.attributesAverage(this.attributes.anticipation, this.attributes.positioning, this.attributes.offTheBall, this.attributes.vision),
            };
        }
        return {
            pace: this.attributesAverage(this.attributes.acceleration, this.attributes.agility, this.attributes.balance, this.attributes.naturalFitness, this.attributes.pace, this.attributes.strength),
            shooting: this.attributesAverage(this.attributes.agility, this.attributes.balance, this.attributes.naturalFitness, this.attributes.strength, this.attributes.finishing, this.attributes.longShots, this.attributes.technique, this.attributes.freeKickTaking, this.attributes.penaltyTaking, this.attributes.jumpingReach),
            passing: this.attributesAverage(this.attributes.agility, this.attributes.balance, this.attributes.naturalFitness, this.attributes.strength, this.attributes.passing, this.attributes.crossing, this.attributes.corners),
            dribbling: this.attributesAverage(this.attributes.agility, this.attributes.balance, this.attributes.naturalFitness, this.attributes.dribbling, this.attributes.firstTouch, this.attributes.technique),
            defending: this.attributesAverage(this.attributes.agility, this.attributes.balance, this.attributes.naturalFitness, this.attributes.strength, this.attributes.tackling, this.attributes.marking, this.attributes.aggression, this.attributes.teamwork, this.attributes.workRate, this.attributes.positioning, this.attributes.anticipation, this.attributes.jumpingReach),
            physique: this.attributesAverage(this.attributes.agility, this.attributes.balance, this.attributes.naturalFitness, this.attributes.strength, this.attributes.jumpingReach, this.attributes.stamina, this.attributes.pace),
        };
    }
    averageRating(ratings) {
        return ratings.reduce((acc, curr) => acc + curr) / ratings.length;
    }
    defenceRating() {
        const rating = this.rating();
        return this.averageRating([
            rating.defending,
            rating.physique,
            rating.pace,
        ]);
    }
    possessionRating() {
        const rating = this.rating();
        return this.averageRating([
            rating.dribbling,
            rating.passing,
            rating.physique,
        ]);
    }
    attackRating() {
        const rating = this.rating();
        return this.averageRating([
            rating.dribbling,
            rating.pace,
            rating.passing,
            rating.shooting,
            rating.physique,
        ]);
    }
    attributesAverage(...attributes) {
        return (attributes.reduce((a, b) => a + b) / attributes.length) / 20 * 100;
    }
}
