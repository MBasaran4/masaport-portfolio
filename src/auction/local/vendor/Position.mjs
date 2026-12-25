// Tobias Bleckert, MIT (see LICENSE). MasaPort adaptation of 265cbb964ce3013edb0a15e7c67a9d36b8724250
export var Position;
(function (Position) {
    Position[Position["GK"] = 0] = "GK";
    Position[Position["LB"] = 1] = "LB";
    Position[Position["LCB"] = 2] = "LCB";
    Position[Position["CB"] = 3] = "CB";
    Position[Position["RCB"] = 4] = "RCB";
    Position[Position["RB"] = 5] = "RB";
    Position[Position["LWB"] = 6] = "LWB";
    Position[Position["LDM"] = 7] = "LDM";
    Position[Position["DM"] = 8] = "DM";
    Position[Position["RDM"] = 9] = "RDM";
    Position[Position["RWB"] = 10] = "RWB";
    Position[Position["LM"] = 11] = "LM";
    Position[Position["LCM"] = 12] = "LCM";
    Position[Position["CM"] = 13] = "CM";
    Position[Position["RCM"] = 14] = "RCM";
    Position[Position["RM"] = 15] = "RM";
    Position[Position["LW"] = 16] = "LW";
    Position[Position["LCOM"] = 17] = "LCOM";
    Position[Position["COM"] = 18] = "COM";
    Position[Position["RCOM"] = 19] = "RCOM";
    Position[Position["RW"] = 20] = "RW";
    Position[Position["LF"] = 21] = "LF";
    Position[Position["CF"] = 22] = "CF";
    Position[Position["RF"] = 23] = "RF";
    Position[Position["ST"] = 24] = "ST";
})(Position || (Position = {}));
export const defencePositions = [
    Position.LB,
    Position.LCB,
    Position.CB,
    Position.RCB,
    Position.RB,
    Position.LWB,
    Position.RWB,
];
export const midfieldPositions = [
    Position.LDM,
    Position.DM,
    Position.RDM,
    Position.LM,
    Position.LCM,
    Position.CM,
    Position.RCM,
    Position.RM,
];
export const attackPositions = [
    Position.LW,
    Position.LCOM,
    Position.COM,
    Position.RCOM,
    Position.RW,
    Position.LF,
    Position.CF,
    Position.RF,
    Position.ST,
];
export const leftPositions = [
    Position.LB,
    Position.LCB,
    Position.LDM,
    Position.LWB,
    Position.LM,
    Position.LCM,
    Position.LW,
    Position.LCOM,
    Position.LF,
];
export const centerPositions = [
    Position.LCB,
    Position.CB,
    Position.RCB,
    Position.LDM,
    Position.DM,
    Position.RDM,
    Position.LCM,
    Position.CM,
    Position.RCM,
    Position.LCOM,
    Position.COM,
    Position.RCOM,
    Position.CF,
    Position.ST,
];
export const rightPositions = [
    Position.RB,
    Position.RCB,
    Position.RDM,
    Position.RWB,
    Position.RM,
    Position.RCM,
    Position.RW,
    Position.RCOM,
    Position.RF,
];
