(() => {
  const TEAM_BLUE = "blue";
  const TEAM_RED = "red";
  const PALETTE = {
    skyTop: "#6f7a7f",
    skyBottom: "#91968d",
    haze: "rgba(178, 174, 160, 0.16)",
    hill: "rgba(68, 74, 70, 0.56)",
    groundTop: "#6b5f4f",
    groundMain: "#4a4136",
    noMansLand: "rgba(53, 45, 38, 0.46)",
    woodDark: "#4b3e34",
    woodLight: "#7a6a54",
    metal: "#4e5556",
    teamBlue: "#4d77b8",
    teamRed: "#b35a5a",
    uniform: "#6a736f",
    vest: "rgba(31, 35, 38, 0.78)"
  };

  const UNIT_DEFS = {
    fusilier: { label: "Fusilier", cost: 80, hp: 100, range: 180, fireRate: 1.2, damage: 16, speed: 32, suppressResist: 0.15 },
    mitrailleur: { label: "Mitrailleur", cost: 120, hp: 115, range: 220, fireRate: 3.2, damage: 8, speed: 26, suppressResist: 0.25 },
    grenadier: { label: "Grenadier", cost: 130, hp: 95, range: 170, fireRate: 0.8, damage: 12, speed: 30, grenadeCd: 8, grenadeDamage: 45, grenadeRadius: 55 },
    sniper: { label: "Sniper", cost: 170, hp: 85, range: 340, fireRate: 0.55, damage: 52, speed: 24, suppressResist: 0.35 },
    tank: { label: "Tank", cost: 420, hp: 420, range: 310, fireRate: 0.35, damage: 78, speed: 12, suppressResist: 0.7, armor: 0.38 },
    helico: { label: "Hélicoptère", cost: 560, hp: 260, range: 290, fireRate: 7.2, damage: 7, speed: 24, suppressResist: 0.65, armor: 0.2 }
  };
  const MIN_UNIT_COST = Math.min(...Object.values(UNIT_DEFS).map((u) => u.cost));

  class Trench {
    constructor(id, x, team, line) {
      this.id = id;
      this.x = x;
      this.team = team;
      this.line = line;
      this.owner = team;
      this.captureTimer = 0;
      this.captureDuration = 6;
      this.width = 120;
      this.depth = 38;
    }

    update(dt, units) {
      const occupants = units.filter((u) => u.alive && Math.abs(u.x - this.x) < this.width * 0.5 && Math.abs(u.y - this.line) < 12);
      const blue = occupants.filter((u) => u.team.name === TEAM_BLUE).length;
      const red = occupants.filter((u) => u.team.name === TEAM_RED).length;

      if (blue > 0 && red === 0 && this.owner !== TEAM_BLUE) {
        this.captureTimer += dt;
        if (this.captureTimer >= this.captureDuration) {
          this.owner = TEAM_BLUE;
          this.captureTimer = 0;
        }
      } else if (red > 0 && blue === 0 && this.owner !== TEAM_RED) {
        this.captureTimer += dt;
        if (this.captureTimer >= this.captureDuration) {
          this.owner = TEAM_RED;
          this.captureTimer = 0;
        }
      } else {
        this.captureTimer = Math.max(0, this.captureTimer - dt * 1.5);
      }
    }

    draw(ctx) {
      const y = this.line;
      const left = this.x - this.width * 0.5;

      ctx.fillStyle = PALETTE.woodDark;
      ctx.fillRect(left, y, this.width, this.depth);
      ctx.fillStyle = this.owner === TEAM_BLUE ? PALETTE.teamBlue : PALETTE.teamRed;
      ctx.fillRect(left, y - 8, this.width, 4);

      const progress = this.captureTimer / this.captureDuration;
      if (progress > 0.01) {
        ctx.fillStyle = "rgba(214, 179, 106, 0.9)";
        ctx.fillRect(left, y - 14, this.width * progress, 4);
      }

      ctx.fillStyle = PALETTE.woodLight;
      for (let i = 0; i < 8; i += 1) {
        ctx.fillRect(left + i * 15, y - 2 + (i % 2), 12, 5);
      }
    }
  }

  class Projectile {
    constructor(type, from, target, damage, speed = 420) {
      this.type = type;
      this.from = from;
      this.target = target;
      this.damage = damage;
      this.x = from.x;
      this.y = from.y - (from.typeKey === "helico" ? 30 : 14);
      this.speed = speed;
      this.alive = true;
      this.radius = type === "grenade" ? 4 : 2;
      this.age = 0;

      if (this.type === "grenade" && this.target) {
        const tx = this.target.x + (Math.random() * 22 - 11);
        const ty = this.target.y - 6;
        const dx = tx - this.x;
        const dy = ty - this.y;
        const flightTime = Math.max(0.65, Math.min(1.05, Math.abs(dx) / 220));
        const gravity = 760;
        this.gravity = gravity;
        this.fuse = flightTime;
        this.targetX = tx;
        this.targetY = ty;
        this.vx = dx / flightTime;
        this.vy = (dy - 0.5 * gravity * flightTime * flightTime) / flightTime;
      }
    }

    update(dt, game) {
      this.age += dt;

      if (this.type === "grenade") {
        this.x += this.vx * dt;
        this.y += this.vy * dt;
        this.vy += this.gravity * dt;

        if (this.age >= this.fuse || this.y >= game.groundY + 8) {
          this.hit(game);
          this.alive = false;
        }
        return;
      }

      if (!this.target || !this.target.alive) {
        this.alive = false;
        return;
      }

      const tx = this.target.x;
      const ty = this.target.y - 14;
      const dx = tx - this.x;
      const dy = ty - this.y;
      const dist = Math.hypot(dx, dy);

      if (dist < 8) {
        this.hit(game);
        this.alive = false;
        return;
      }

      this.x += (dx / dist) * this.speed * dt;
      this.y += (dy / dist) * this.speed * dt;
    }

    hit(game) {
      const fromTeam = this.from.team.name;
      if (this.type === "bullet") {
        this.target.takeDamage(this.damage, this.from);
        game.spawnSmoke(this.target.x, this.target.y - 10, 0.25);
      } else if (this.type === "grenade") {
        game.explode(this.x, this.y, this.from, this.damage, this.from.stats.grenadeRadius || 50, fromTeam);
      }
    }

    draw(ctx) {
      ctx.fillStyle = this.type === "grenade" ? "#c7aa78" : "#ddd9cf";
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
      ctx.fill();

      if (this.type === "grenade") {
        ctx.fillStyle = "rgba(100, 100, 95, 0.35)";
        ctx.beginPath();
        ctx.arc(this.x - this.vx * 0.01, this.y - this.vy * 0.01, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  class Unit {
    constructor(id, typeKey, team, x, y) {
      this.id = id;
      this.typeKey = typeKey;
      this.stats = { ...UNIT_DEFS[typeKey] };
      this.team = team;
      this.x = x;
      this.y = y;
      this.hp = this.stats.hp;
      this.alive = true;
      this.suppression = 0;
      this.fireTimer = 0;
      this.specialTimer = 0;
      this.covered = false;
      this.target = null;
      this.retreatTimer = 0;
      this.lastDamageTime = 0;
      this.walkPhase = Math.random() * Math.PI * 2;
    }

    get effectiveSpeed() {
      return this.stats.speed * (1 - Math.min(0.55, this.suppression));
    }

    get direction() {
      return this.team.name === TEAM_BLUE ? 1 : -1;
    }

    takeDamage(amount, attacker) {
      const coverMult = this.covered ? 0.72 : 1;
      this.hp -= amount * coverMult;
      if (this.typeKey === "tank") {
        this.hp += amount * coverMult * (this.stats.armor || 0);
      }
      this.suppression = Math.min(1, this.suppression + 0.22 * (1 - (this.stats.suppressResist || 0)));
      this.lastDamageTime = performance.now() * 0.001;
      if (this.hp <= 0) {
        this.alive = false;
        this.team.killsTaken += 1;
        attacker.team.kills += 1;
      }
    }

    chooseTarget(game) {
      const enemies = game.units.filter((u) => u.alive && u.team !== this.team);
      let best = null;
      let bestDist = Infinity;
      for (const enemy of enemies) {
        const d = Math.abs(enemy.x - this.x);
        if (d < bestDist) {
          bestDist = d;
          best = enemy;
        }
      }
      this.target = best;
      return best;
    }

    inFriendlyTrench(game) {
      if (this.typeKey === "helico") return false;
      const trench = game.trenches.find((t) => Math.abs(t.x - this.x) < t.width * 0.42 && Math.abs(t.line - this.y) < 10);
      if (!trench) return false;
      return trench.owner === this.team.name;
    }

    update(dt, game) {
      if (!this.alive) return;
      const prevX = this.x;

      this.suppression = Math.max(0, this.suppression - dt * 0.12);
      this.fireTimer += dt;
      this.specialTimer += dt;

      const enemy = this.chooseTarget(game);
      if (!enemy) return;

      const dist = Math.abs(enemy.x - this.x);
      const lowHp = this.hp < this.stats.hp * 0.3;
      this.covered = this.typeKey === "helico" ? false : this.inFriendlyTrench(game);

      if (this.typeKey !== "helico" && (this.suppression > 0.75 || lowHp) && dist < this.stats.range * 0.9) {
        this.retreatTimer = Math.min(1.6, this.retreatTimer + dt);
      } else {
        this.retreatTimer = Math.max(0, this.retreatTimer - dt * 1.5);
      }

      if (this.typeKey === "helico") {
        if (dist > this.stats.range * 0.62) {
          this.x += this.direction * this.effectiveSpeed * dt;
        } else if (dist < this.stats.range * 0.35) {
          this.x -= this.direction * this.effectiveSpeed * dt * 0.55;
        }
        this.y += Math.sin(this.walkPhase * 0.8) * dt * 7;
        this.y = Math.max(185, Math.min(255, this.y));
      } else if (this.retreatTimer > 0.55) {
        this.x -= this.direction * this.effectiveSpeed * dt * 0.8;
      } else if (dist > this.stats.range * 0.72) {
        this.x += this.direction * this.effectiveSpeed * dt;
      }

      const fireDelay = 1 / this.stats.fireRate;
      if (dist <= this.stats.range && this.fireTimer >= fireDelay) {
        this.fireTimer = 0;
        const bullet = new Projectile("bullet", this, enemy, this.stats.damage, 430);
        game.projectiles.push(bullet);
        enemy.suppression = Math.min(1, enemy.suppression + 0.08);
      }

      if (
        this.typeKey === "grenadier" &&
        enemy.typeKey !== "helico" &&
        dist <= this.stats.range * 0.95 &&
        this.specialTimer >= this.stats.grenadeCd
      ) {
        this.specialTimer = 0;
        const grenade = new Projectile("grenade", this, enemy, this.stats.grenadeDamage, 260);
        game.projectiles.push(grenade);
      }

      if (this.typeKey === "tank" && dist <= this.stats.range && this.specialTimer >= 4.8) {
        this.specialTimer = 0;
        game.explode(enemy.x, enemy.y, this, 55, 42, this.team.name);
        game.spawnSmoke(enemy.x, enemy.y - 8, 0.7, "rgba(120,110,95,0.48)");
      }

      this.x = Math.max(20, Math.min(game.width - 20, this.x));
      const moved = Math.abs(this.x - prevX);
      this.walkPhase += dt * (moved > 0.03 ? 9 : 2.5);
    }

    draw(ctx) {
      if (!this.alive) return;

      const teamAccent = this.team.name === TEAM_BLUE ? PALETTE.teamBlue : PALETTE.teamRed;
      const dir = this.direction;
      const crouch = this.covered ? 4 : 0;
      const bob = Math.sin(this.walkPhase) * (this.covered ? 0.6 : 1.4);
      const baseX = this.x;
      const baseY = this.y + bob + crouch;
      const legSwing = Math.sin(this.walkPhase) * (this.covered ? 1.5 : 3.3);

      // Ombre au sol
      ctx.fillStyle = "rgba(0,0,0,0.22)";
      if (this.typeKey !== "helico") {
        ctx.beginPath();
        ctx.ellipse(baseX, this.y + 1, this.typeKey === "tank" ? 13 : 8, this.typeKey === "tank" ? 4 : 3, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      if (this.typeKey === "helico") {
        const hY = this.y - 36;
        const hull = this.team.name === TEAM_BLUE ? "#65747d" : "#7b6969";
        const hullDark = this.team.name === TEAM_BLUE ? "#4e5b62" : "#625656";
        const accent = this.team.name === TEAM_BLUE ? PALETTE.teamBlue : PALETTE.teamRed;
        const rotorPhase = Math.sin(this.walkPhase * 2.8);

        // ombre portée sol
        ctx.fillStyle = "rgba(0,0,0,0.2)";
        ctx.beginPath();
        ctx.ellipse(baseX + dir * 4, this.y + 36, 30, 8, 0, 0, Math.PI * 2);
        ctx.fill();

        // queue
        ctx.strokeStyle = "#43494b";
        ctx.lineWidth = 4.2;
        ctx.beginPath();
        ctx.moveTo(baseX - dir * 12, hY - 1);
        ctx.lineTo(baseX - dir * 36, hY - 3);
        ctx.stroke();
        ctx.fillStyle = "#3d4244";
        ctx.fillRect(baseX - dir * 39 - 3, hY - 6, 6, 6);

        // corps
        ctx.fillStyle = hull;
        ctx.beginPath();
        ctx.ellipse(baseX, hY, 20, 11.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = hullDark;
        ctx.beginPath();
        ctx.ellipse(baseX + dir * 11, hY + 0.4, 11, 8.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "rgba(135, 155, 165, 0.7)";
        ctx.beginPath();
        ctx.ellipse(baseX + dir * 12.8, hY - 0.4, 5.4, 3.9, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = accent;
        ctx.fillRect(baseX - 3, hY + 7, 6, 2.5);

        // panneaux et rivets
        ctx.strokeStyle = "rgba(35, 40, 42, 0.6)";
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(baseX - dir * 4, hY - 8);
        ctx.lineTo(baseX + dir * 7, hY - 6);
        ctx.moveTo(baseX - dir * 5, hY + 2);
        ctx.lineTo(baseX + dir * 9, hY + 2);
        ctx.stroke();

        // skids
        ctx.strokeStyle = "#2f3335";
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(baseX - 16, hY + 13);
        ctx.lineTo(baseX + 18, hY + 13);
        ctx.moveTo(baseX - 12, hY + 10.2);
        ctx.lineTo(baseX - 12, hY + 14.5);
        ctx.moveTo(baseX + 13.5, hY + 10.2);
        ctx.lineTo(baseX + 13.5, hY + 14.5);
        ctx.stroke();

        // rotor principal (flou de rotation)
        ctx.strokeStyle = `rgba(42, 45, 47, ${0.35 + Math.abs(rotorPhase) * 0.2})`;
        ctx.lineWidth = 3.6;
        ctx.beginPath();
        ctx.moveTo(baseX - 40, hY - 14);
        ctx.lineTo(baseX + 40, hY - 14);
        ctx.stroke();
        ctx.strokeStyle = "rgba(55, 60, 62, 0.35)";
        ctx.beginPath();
        ctx.moveTo(baseX - 29, hY - 18);
        ctx.lineTo(baseX + 29, hY - 10);
        ctx.stroke();
        ctx.fillStyle = "#2f3436";
        ctx.beginPath();
        ctx.arc(baseX, hY - 13.5, 2.2, 0, Math.PI * 2);
        ctx.fill();

        // rotor de queue
        ctx.strokeStyle = "rgba(45, 48, 50, 0.7)";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(baseX - dir * 39, hY - 7);
        ctx.lineTo(baseX - dir * 39, hY + 2);
        ctx.moveTo(baseX - dir * 43, hY - 2.5);
        ctx.lineTo(baseX - dir * 35, hY - 2.5);
        ctx.stroke();

        // mitrailleuse de nez
        ctx.strokeStyle = "#24292b";
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.moveTo(baseX + dir * 15, hY + 2);
        ctx.lineTo(baseX + dir * 29, hY + 2.4);
        ctx.stroke();

        if (this.fireTimer < 0.05) {
          ctx.fillStyle = "rgba(255, 219, 130, 0.88)";
          ctx.beginPath();
          ctx.arc(baseX + dir * 30.5, hY + 2.6, 2.4, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.fillStyle = "#111";
        ctx.fillRect(baseX - 15, this.y - 58, 30, 4);
        ctx.fillStyle = "#7dd17f";
        const hpHW = (this.hp / this.stats.hp) * 30;
        ctx.fillRect(baseX - 15, this.y - 58, Math.max(0, hpHW), 4);
        return;
      }

      if (this.typeKey === "tank") {
        const hullColor = this.team.name === TEAM_BLUE ? "#5d6f7b" : "#756665";
        const hullDark = this.team.name === TEAM_BLUE ? "#495862" : "#5f5151";
        const accent = this.team.name === TEAM_BLUE ? PALETTE.teamBlue : PALETTE.teamRed;
        const tY = this.y - 16;

        // ombre large au sol
        ctx.fillStyle = "rgba(0,0,0,0.24)";
        ctx.beginPath();
        ctx.ellipse(baseX + dir * 1.5, this.y + 3, 24, 6, 0, 0, Math.PI * 2);
        ctx.fill();

        // coque principale
        ctx.fillStyle = hullColor;
        ctx.fillRect(baseX - 22, tY - 9, 44, 15);
        ctx.fillStyle = hullDark;
        ctx.fillRect(baseX - 15, tY - 17, 30, 9);
        ctx.fillStyle = "#2f3538";
        ctx.fillRect(baseX - 7, tY - 20, 14, 4);

        // marquage equipe discret
        ctx.fillStyle = accent;
        ctx.fillRect(baseX - 4, tY - 14, 8, 2.5);

        // canon
        ctx.strokeStyle = "#2e3234";
        ctx.lineWidth = 3.4;
        ctx.beginPath();
        ctx.moveTo(baseX + dir * 9, tY - 15);
        ctx.lineTo(baseX + dir * 31, tY - 15);
        ctx.stroke();

        // socle chenilles
        ctx.fillStyle = "#2a2f32";
        ctx.fillRect(baseX - 25, tY + 5, 50, 7);
        ctx.fillStyle = "#151719";
        for (let i = 0; i < 8; i += 1) {
          ctx.beginPath();
          ctx.arc(baseX - 21 + i * 6, tY + 8.5, 2.1, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.strokeStyle = "rgba(55, 60, 62, 0.55)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(baseX - 23, tY + 6.4);
        ctx.lineTo(baseX + 23, tY + 6.4);
        ctx.moveTo(baseX - 23, tY + 10.8);
        ctx.lineTo(baseX + 23, tY + 10.8);
        ctx.stroke();

        // panneau / rivets
        ctx.strokeStyle = "rgba(30, 34, 36, 0.45)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(baseX - 16, tY - 3);
        ctx.lineTo(baseX + 16, tY - 3);
        ctx.moveTo(baseX - 10, tY + 1);
        ctx.lineTo(baseX + 10, tY + 1);
        ctx.stroke();

        ctx.fillStyle = "#111";
        ctx.fillRect(baseX - 18, this.y - 36, 36, 4);
        ctx.fillStyle = "#7dd17f";
        const hpTW = (this.hp / this.stats.hp) * 36;
        ctx.fillRect(baseX - 18, this.y - 36, Math.max(0, hpTW), 4);
        return;
      }

      // Stickman réaliste articulé
      const hipX = baseX;
      const hipY = baseY - 2;
      const shoulderX = baseX + dir * 0.8;
      const shoulderY = baseY - 14;
      const headX = baseX + dir * 0.5;
      const headY = shoulderY - 4.8;
      const upperLeg = this.covered ? 4.5 : 6.6;
      const lowerLeg = this.covered ? 3.6 : 5.4;
      const upperArm = 4.8;
      const lowerArm = 4.8;
      const stride = this.covered ? legSwing * 0.35 : legSwing;
      const kneeFrontX = hipX + dir * (1.4 + stride);
      const kneeFrontY = hipY + upperLeg;
      const footFrontX = kneeFrontX + dir * (1.2 + stride * 0.55);
      const footFrontY = kneeFrontY + lowerLeg;
      const kneeBackX = hipX - dir * (1.0 + stride);
      const kneeBackY = hipY + upperLeg;
      const footBackX = kneeBackX - dir * (1.0 + stride * 0.45);
      const footBackY = kneeBackY + lowerLeg;

      const weaponY = shoulderY + (this.covered ? 1.5 : 0.5);
      const weaponLength = this.typeKey === "sniper" ? 15 : this.typeKey === "mitrailleur" ? 12 : 10;
      const aimJitter = this.typeKey === "sniper" ? 0 : Math.sin(this.walkPhase * 0.7) * 0.35;
      const handFrontX = shoulderX + dir * 4.2;
      const handFrontY = shoulderY + 1.8 + aimJitter;
      const handBackX = shoulderX + dir * 1.8;
      const handBackY = shoulderY + 3.4;

      ctx.strokeStyle = "#25282a";
      ctx.lineWidth = 2.1;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      // Colonne + bassin
      ctx.beginPath();
      ctx.moveTo(shoulderX, shoulderY);
      ctx.lineTo(hipX, hipY);
      ctx.stroke();

      // Jambes articulées
      ctx.beginPath();
      ctx.moveTo(hipX, hipY);
      ctx.lineTo(kneeFrontX, kneeFrontY);
      ctx.lineTo(footFrontX, footFrontY);
      ctx.moveTo(hipX, hipY);
      ctx.lineTo(kneeBackX, kneeBackY);
      ctx.lineTo(footBackX, footBackY);
      ctx.stroke();

      // Bras articulés en position de tir
      const elbowFrontX = shoulderX + dir * 2.6;
      const elbowFrontY = shoulderY + 1.5;
      const elbowBackX = shoulderX + dir * 1.1;
      const elbowBackY = shoulderY + 3.1;
      ctx.beginPath();
      ctx.moveTo(shoulderX, shoulderY);
      ctx.lineTo(elbowFrontX, elbowFrontY);
      ctx.lineTo(handFrontX, handFrontY);
      ctx.moveTo(shoulderX, shoulderY + 0.4);
      ctx.lineTo(elbowBackX, elbowBackY);
      ctx.lineTo(handBackX, handBackY);
      ctx.stroke();

      // Tête + casque
      ctx.fillStyle = "#ccb096";
      ctx.beginPath();
      ctx.arc(headX, headY, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#5f6662";
      ctx.beginPath();
      ctx.arc(headX, headY - 0.9, 3.8, Math.PI, 0);
      ctx.fill();

      // Gilet/torse discret pour renforcer la lisibilité
      ctx.strokeStyle = PALETTE.vest;
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(shoulderX + dir * 0.2, shoulderY + 0.3);
      ctx.lineTo(hipX + dir * 0.2, hipY - 0.3);
      ctx.stroke();

      // Brassard équipe
      ctx.strokeStyle = teamAccent;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(shoulderX + dir * 1.2, shoulderY + 1.8);
      ctx.lineTo(shoulderX + dir * 1.2, shoulderY + 4.2);
      ctx.stroke();

      // Arme
      ctx.strokeStyle = "#2f3437";
      ctx.lineWidth = 2.4;
      const muzzleX = shoulderX + dir * weaponLength;
      const muzzleY = weaponY + aimJitter;
      ctx.beginPath();
      ctx.moveTo(handBackX, handBackY);
      ctx.lineTo(muzzleX, muzzleY);
      ctx.stroke();

      // Détails de rôle
      if (this.typeKey === "grenadier") {
        ctx.fillStyle = "#6e6a58";
        ctx.beginPath();
        ctx.arc(hipX - dir * 2.6, hipY - 4.2, 1.6, 0, Math.PI * 2);
        ctx.fill();
      } else if (this.typeKey === "sniper") {
        ctx.fillStyle = "#1f2225";
        ctx.fillRect(muzzleX - dir * 5.2, muzzleY - 1.7, 2.4, 1.7);
      }

      // Flash de tir
      if (this.fireTimer < 0.06) {
        ctx.fillStyle = "rgba(255, 219, 130, 0.8)";
        ctx.beginPath();
        ctx.arc(muzzleX + dir * 1.6, muzzleY, 1.7, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.lineCap = "butt";
      ctx.lineJoin = "miter";

      if (this.covered) {
        ctx.fillStyle = "rgba(255,255,255,0.13)";
        ctx.fillRect(baseX - 8, this.y - 5, 16, 5);
      }

      // Barre de vie
      ctx.fillStyle = "#111";
      ctx.fillRect(baseX - 10, this.y - 24, 20, 3);
      ctx.fillStyle = "#7dd17f";
      const hpW = (this.hp / this.stats.hp) * 20;
      ctx.fillRect(baseX - 10, this.y - 24, Math.max(0, hpW), 3);
    }
  }

  class Team {
    constructor(name, color, budget) {
      this.name = name;
      this.color = color;
      this.budget = budget;
      this.kills = 0;
      this.killsTaken = 0;
      this.composition = {
        fusilier: 0,
        mitrailleur: 0,
        grenadier: 0,
        sniper: 0,
        tank: 0,
        helico: 0
      };
    }

    get totalCost() {
      return Object.entries(this.composition).reduce((sum, [key, count]) => sum + UNIT_DEFS[key].cost * count, 0);
    }

    get remaining() {
      return this.budget - this.totalCost;
    }

    resetComposition() {
      for (const key of Object.keys(this.composition)) {
        this.composition[key] = 0;
      }
    }

    autoCompose() {
      this.resetComposition();
      const picks = ["fusilier", "fusilier", "mitrailleur", "grenadier", "sniper", "tank", "helico"];
      let safety = 0;
      while (this.remaining >= 80 && safety < 200) {
        safety += 1;
        const key = picks[Math.floor(Math.random() * picks.length)];
        if (UNIT_DEFS[key].cost <= this.remaining) {
          this.composition[key] += 1;
        } else {
          const affordable = Object.keys(UNIT_DEFS).filter((k) => UNIT_DEFS[k].cost <= this.remaining);
          if (affordable.length === 0) break;
          const fallback = affordable[Math.floor(Math.random() * affordable.length)];
          this.composition[fallback] += 1;
        }
      }

      if (this.totalCost === 0) {
        this.composition.fusilier = 1;
      }
    }
  }

  class UI {
    constructor(game) {
      this.game = game;
      this.hud = document.getElementById("hud");
      this.unitCards = document.getElementById("unitCards");
      this.squadSummary = document.getElementById("squadSummary");
      this.startBtn = document.getElementById("startBtn");
      this.clearBtn = document.getElementById("clearBtn");
      this.infinitePointsBtn = document.getElementById("infinitePointsBtn");
      this.endScreen = document.getElementById("endScreen");
      this.endTitle = document.getElementById("endTitle");
      this.endStats = document.getElementById("endStats");
      this.replayBtn = document.getElementById("replayBtn");
      this.prepPanel = document.getElementById("prepPanel");
      this.layout = document.querySelector(".layout");

      this.bind();
      this.renderCards();
      this.renderSummary();
    }

    bind() {
      this.startBtn.addEventListener("click", () => this.game.startBattle());
      this.clearBtn.addEventListener("click", () => {
        this.game.resetForPreparation();
        this.renderSummary();
        this.renderCards();
      });
      this.infinitePointsBtn.addEventListener("click", () => {
        this.game.infinitePoints = !this.game.infinitePoints;
        this.infinitePointsBtn.textContent = this.game.infinitePoints ? "Points illimités: ON" : "Points illimités: OFF";
        this.game.syncBudgets();
        this.renderSummary();
        this.renderCards();
        this.updateHUD();
      });
      this.replayBtn.addEventListener("click", () => {
        this.game.handleEndScreenContinue();
      });
    }

    renderCards() {
      this.unitCards.innerHTML = "";

      for (const [key, def] of Object.entries(UNIT_DEFS)) {
        const card = document.createElement("article");
        card.className = "unit-card";

        const aliveBlue = this.game.units.filter((u) => u.alive && u.team.name === TEAM_BLUE && u.typeKey === key).length;

        card.innerHTML = `
          <h3>${def.label}</h3>
          <div class="stats">
            <span>Coût: ${def.cost}</span>
            <span>PV: ${def.hp}</span>
            <span>Portée: ${def.range}</span>
            <span>Cadence: ${def.fireRate.toFixed(2)}/s</span>
            <span>Dégâts: ${def.damage}</span>
            <span>Vitesse: ${def.speed}</span>
          </div>
          <div class="card-actions">
            <button class="btn secondary spawn-btn">Spawn</button>
            <span class="counter">Actifs: ${aliveBlue}</span>
          </div>
        `;

        const spawnBtn = card.querySelector(".spawn-btn");
        spawnBtn.disabled = !this.game.running || (!this.game.infinitePoints && this.game.playerPoints < def.cost);
        spawnBtn.addEventListener("click", () => {
          const spawned = this.game.spawnPlayerUnit(key);
          if (spawned) {
            this.renderSummary();
            this.renderCards();
            this.updateHUD();
          }
        });

        this.unitCards.appendChild(card);
      }
    }

    renderSummary() {
      const blue = this.game.blueTeam;
      const enemyBudget = this.game.getEnemyBudgetForLevel(this.game.currentLevel);
      const displayPoints = this.game.infinitePoints ? "∞" : this.game.playerPoints;
      this.squadSummary.innerHTML = `
        <strong>Niveau:</strong> ${this.game.currentLevel}<br>
        <strong>Points disponibles:</strong> ${displayPoints}<br>
        <strong>Coût dernière vague:</strong> ${this.game.lastBattleSpent}<br>
        <strong>Budget ennemi estimé:</strong> ${enemyBudget}<br>
        <strong>Renforts:</strong> Clique sur une unité pour la déployer en temps réel
      `;
      this.startBtn.disabled = this.game.running;
      this.startBtn.textContent = this.game.running ? "Bataille en cours" : "Démarrer la bataille";
      this.clearBtn.textContent = this.game.running ? "Réinitialiser" : "Nouvelle manche";
    }

    updateHUD() {
      const game = this.game;
      const blueAlive = game.units.filter((u) => u.alive && u.team.name === TEAM_BLUE).length;
      const redAlive = game.units.filter((u) => u.alive && u.team.name === TEAM_RED).length;

      this.hud.innerHTML = `
        <span class="hud-item">Niveau: ${game.currentLevel}</span>
        <span class="hud-item">Réserve points: ${game.infinitePoints ? "∞" : game.playerPoints}</span>
        <span class="hud-item">Unités Bleues: ${blueAlive}</span>
        <span class="hud-item">Unités Rouges: ${redAlive}</span>
        <span class="hud-item">Renforts en direct: ON</span>
      `;
    }

    showEnd(winner, statsText, continueLabel = "Rejouer") {
      this.endTitle.textContent = winner;
      this.endStats.textContent = statsText;
      this.replayBtn.textContent = continueLabel;
      this.endScreen.classList.remove("hidden");
    }
  }

  class Game {
    constructor() {
      this.canvas = document.getElementById("gameCanvas");
      this.ctx = this.canvas.getContext("2d");
      this.width = this.canvas.width;
      this.height = this.canvas.height;
      this.groundY = 400;

      this.blueTeam = new Team(TEAM_BLUE, "#3f83ff", 1200);
      this.redTeam = new Team(TEAM_RED, "#ff5a5a", 1200);
      this.currentLevel = 1;
      this.playerPoints = 1200;
      this.infinitePoints = false;
      this.lastBattleSpent = 0;
      this.lastReward = 0;
      this.pendingOutcome = null;

      this.trenches = [];
      this.units = [];
      this.projectiles = [];
      this.effects = [];
      this.scenery = null;

      this.running = false;
      this.lastTime = performance.now();
      this.unitId = 1;
      this.spawnSlots = { blue: 0, red: 0 };

      this.ui = new UI(this);
      this.syncBudgets();
      this.setupTrenches();
      this.generateScenery();
      this.loop = this.loop.bind(this);
      requestAnimationFrame(this.loop);
    }

    generateScenery() {
      const craters = [];
      for (let i = 0; i < 22; i += 1) {
        const x = 120 + Math.random() * (this.width - 240);
        const y = this.groundY - 16 + Math.random() * 30;
        const r = 10 + Math.random() * 26;
        craters.push({ x, y, r });
      }

      const stumps = [];
      for (let i = 0; i < 18; i += 1) {
        const x = 80 + i * 66 + Math.random() * 28;
        const h = 8 + Math.random() * 20;
        stumps.push({ x, h });
      }

      const smokeColumns = [];
      for (let i = 0; i < 7; i += 1) {
        const x = 140 + i * 170 + Math.random() * 60;
        const size = 18 + Math.random() * 18;
        smokeColumns.push({ x, size, drift: Math.random() * Math.PI * 2 });
      }

      this.scenery = { craters, stumps, smokeColumns };
    }

    getEnemyBudgetForLevel(level) {
      return Math.min(3200, 900 + (level - 1) * 180);
    }

    syncBudgets() {
      if (!this.infinitePoints && this.playerPoints < MIN_UNIT_COST) {
        this.playerPoints += 220;
      }
      this.blueTeam.budget = this.infinitePoints ? 999999 : this.playerPoints;
      this.redTeam.budget = this.getEnemyBudgetForLevel(this.currentLevel);
    }

    setupTrenches() {
      this.trenches = [];
    }

    resetForPreparation() {
      this.running = false;
      this.units = [];
      this.projectiles = [];
      this.effects = [];
      this.lastBattleSpent = 0;
      this.lastReward = 0;
      this.spawnSlots = { blue: 0, red: 0 };
      this.blueTeam.kills = 0;
      this.blueTeam.killsTaken = 0;
      this.redTeam.kills = 0;
      this.redTeam.killsTaken = 0;
      this.blueTeam.resetComposition();
      this.pendingOutcome = null;
      this.syncBudgets();
      this.setupTrenches();
      this.ui.renderCards();
      this.ui.renderSummary();
      this.ui.updateHUD();
      this.ui.layout.classList.remove("battle-mode");
    }

    startBattle() {
      if (this.running) return;
      this.syncBudgets();
      this.running = true;
      this.units = [];
      this.projectiles = [];
      this.effects = [];
      this.spawnSlots = { blue: 0, red: 0 };
      this.blueTeam.kills = 0;
      this.blueTeam.killsTaken = 0;
      this.redTeam.kills = 0;
      this.redTeam.killsTaken = 0;
      this.setupTrenches();

      this.lastBattleSpent = 0;
      this.syncBudgets();
      this.redTeam.autoCompose();
      this.ui.renderCards();
      this.ui.renderSummary();

      this.spawnTeam(this.redTeam);

      this.ui.prepPanel.style.display = "block";
      this.ui.layout.classList.remove("battle-mode");
      this.ui.updateHUD();
    }

    canPlayerSpawnAny() {
      return this.infinitePoints || this.playerPoints >= MIN_UNIT_COST;
    }

    spawnSingleUnit(team, key) {
      const isBlue = team.name === TEAM_BLUE;
      const rows = [300, 350, 400];
      const slot = isBlue ? this.spawnSlots.blue : this.spawnSlots.red;
      const spawnXBase = isBlue ? 85 : this.width - 85;
      const laneCount = key === "helico" ? 2 : rows.length;
      const line = key === "helico" ? (220 + (slot % laneCount) * 18) : rows[slot % laneCount];
      const rank = Math.floor(slot / laneCount);
      const x = spawnXBase + (isBlue ? -1 : 1) * rank * 14;

      const unit = new Unit(this.unitId++, key, team, x, line);
      this.units.push(unit);
      if (isBlue) this.spawnSlots.blue += 1;
      else this.spawnSlots.red += 1;
      return unit;
    }

    spawnPlayerUnit(key) {
      if (!this.running) return false;
      const def = UNIT_DEFS[key];
      if (!def) return false;
      if (!this.infinitePoints && this.playerPoints < def.cost) return false;

      if (!this.infinitePoints) {
        this.playerPoints = Math.max(0, this.playerPoints - def.cost);
      }
      this.lastBattleSpent += def.cost;
      this.syncBudgets();
      this.spawnSingleUnit(this.blueTeam, key);
      return true;
    }

    handleEndScreenContinue() {
      this.ui.endScreen.classList.add("hidden");
      this.ui.prepPanel.style.display = "block";
      this.ui.layout.classList.remove("battle-mode");
      this.resetForPreparation();
    }

    spawnTeam(team) {
      for (const [key, count] of Object.entries(team.composition)) {
        for (let i = 0; i < count; i += 1) {
          this.spawnSingleUnit(team, key);
        }
      }
    }

    explode(x, y, sourceUnit, damage, radius, sourceTeam) {
      this.spawnSmoke(x, y - 10, 0.8, "rgba(210,190,150,0.65)");
      this.spawnSmoke(x + 10, y - 4, 0.5, "rgba(120,120,120,0.55)");
      for (const unit of this.units) {
        if (!unit.alive || unit.team.name === sourceTeam) continue;
        const d = Math.hypot(unit.x - x, unit.y - y);
        if (d < radius) {
          const falloff = 1 - d / radius;
          unit.takeDamage(damage * falloff, sourceUnit);
          unit.suppression = Math.min(1, unit.suppression + 0.35);
        }
      }
    }

    spawnSmoke(x, y, duration, color = "rgba(180,180,180,0.4)") {
      this.effects.push({ type: "smoke", x, y, timer: duration, max: duration, color });
    }

    updateEffects(dt) {
      for (const fx of this.effects) {
        fx.timer -= dt;
        if (fx.type === "smoke") {
          fx.y -= dt * 14;
        }
      }

      const exploding = this.effects.filter((fx) => fx.type === "marker" && fx.timer <= 0);
      for (const marker of exploding) {
        this.explode(marker.x, marker.y, marker.source, marker.damage, marker.radius, marker.source.team.name);
      }

      this.effects = this.effects.filter((fx) => fx.timer > 0);
    }

    update(dt) {
      if (!this.running) return;

      for (const unit of this.units) {
        unit.update(dt, this);
      }

      for (const p of this.projectiles) {
        p.update(dt, this);
      }

      this.projectiles = this.projectiles.filter((p) => p.alive);
      this.updateEffects(dt);

      this.checkEnd();
      this.ui.updateHUD();
    }

    checkEnd() {
      const blueAlive = this.units.some((u) => u.alive && u.team.name === TEAM_BLUE);
      const redAlive = this.units.some((u) => u.alive && u.team.name === TEAM_RED);

      let winner = null;
      if (!redAlive) {
        winner = "Victoire Bleue";
      } else if (!blueAlive && !this.canPlayerSpawnAny()) {
        winner = "Victoire Rouge";
      }

      if (winner) {
        this.running = false;
        const blueLeft = this.units.filter((u) => u.alive && u.team.name === TEAM_BLUE).length;
        const redLeft = this.units.filter((u) => u.alive && u.team.name === TEAM_RED).length;
        const victory = winner === "Victoire Bleue";
        if (victory) {
          this.lastReward = 260 + this.currentLevel * 70 + blueLeft * 18 + this.blueTeam.kills * 5;
          this.playerPoints += this.lastReward;
          this.currentLevel += 1;
          this.pendingOutcome = "victory";
        } else {
          this.lastReward = 140 + this.currentLevel * 30 + Math.max(0, this.blueTeam.kills) * 3;
          this.playerPoints += this.lastReward;
          this.pendingOutcome = "defeat";
        }

        this.syncBudgets();
        const stats = `Bleu: ${this.blueTeam.kills} éliminations (${blueLeft} survivants) | Rouge: ${this.redTeam.kills} éliminations (${redLeft} survivants) | +${this.lastReward} points`;
        const label = victory ? "Niveau suivant" : "Réessayer ce niveau";
        this.ui.showEnd(winner, stats, label);
      }
    }

    drawTerrain() {
      const ctx = this.ctx;
      ctx.clearRect(0, 0, this.width, this.height);

      // Ciel nuageux en dégradé
      const sky = ctx.createLinearGradient(0, 0, 0, this.groundY - 30);
      sky.addColorStop(0, PALETTE.skyTop);
      sky.addColorStop(0.58, "#859092");
      sky.addColorStop(1, PALETTE.skyBottom);
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, this.width, this.groundY - 50);

      // Brume de fond
      ctx.fillStyle = PALETTE.haze;
      ctx.fillRect(0, this.groundY - 110, this.width, 65);

      // Collines en arrière-plan
      ctx.fillStyle = PALETTE.hill;
      ctx.beginPath();
      ctx.moveTo(0, this.groundY - 70);
      for (let x = 0; x <= this.width; x += 80) {
        const y = this.groundY - 90 + Math.sin(x * 0.012) * 18;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(this.width, this.groundY - 30);
      ctx.lineTo(0, this.groundY - 30);
      ctx.closePath();
      ctx.fill();

      // Bande de terre supérieure
      ctx.fillStyle = PALETTE.groundTop;
      ctx.fillRect(0, this.groundY - 60, this.width, 80);

      // Terre principale
      ctx.fillStyle = PALETTE.groundMain;
      ctx.fillRect(0, this.groundY + 20, this.width, this.height - this.groundY);

      // No man's land assombri
      ctx.fillStyle = PALETTE.noMansLand;
      ctx.fillRect(this.width / 2 - 130, this.groundY - 48, 260, 52);

      // Ligne médiane de désolation
      ctx.fillStyle = "rgba(0,0,0,0.18)";
      ctx.fillRect(this.width / 2 - 1, this.groundY - 70, 2, 115);

      // Pieux et débris
      for (const stump of this.scenery.stumps) {
        const x = stump.x;
        const h = stump.h;
        ctx.fillStyle = "#594b3f";
        ctx.fillRect(x, this.groundY - h, 12, h);
        ctx.strokeStyle = "rgba(20, 20, 20, 0.35)";
        ctx.beginPath();
        ctx.moveTo(x + 2, this.groundY - h + 2);
        ctx.lineTo(x + 10, this.groundY - h + 1);
        ctx.stroke();
      }

      // Arbres plus réalistes (silhouette sombre + texture + branches irrégulières)
      const trees = [
        { x: 150, h: 84, w: 12, lean: -0.02 },
        { x: 340, h: 92, w: 13, lean: 0.015 },
        { x: 610, h: 88, w: 11, lean: -0.012 },
        { x: 890, h: 96, w: 13, lean: 0.02 },
        { x: 1110, h: 82, w: 10, lean: -0.018 }
      ];
      for (const tree of trees) {
        const baseY = this.groundY - 42;
        const topY = baseY - tree.h;
        const trunkX = tree.x;
        const leanOffset = tree.h * tree.lean;

        // Ombre de l'arbre au sol
        ctx.fillStyle = "rgba(0,0,0,0.16)";
        ctx.beginPath();
        ctx.ellipse(trunkX + 8, baseY + 3, 20, 5, 0, 0, Math.PI * 2);
        ctx.fill();

        // Tronc principal
        ctx.fillStyle = "#3f342c";
        ctx.beginPath();
        ctx.moveTo(trunkX - tree.w * 0.5, baseY);
        ctx.lineTo(trunkX + tree.w * 0.5, baseY);
        ctx.lineTo(trunkX + tree.w * 0.38 + leanOffset, topY);
        ctx.lineTo(trunkX - tree.w * 0.42 + leanOffset, topY);
        ctx.closePath();
        ctx.fill();

        // Texture verticale du tronc
        ctx.strokeStyle = "rgba(82, 69, 56, 0.55)";
        ctx.lineWidth = 1.1;
        for (let i = -2; i <= 2; i += 1) {
          ctx.beginPath();
          ctx.moveTo(trunkX + i * 1.8, baseY - 3);
          ctx.lineTo(trunkX + i * 1.2 + leanOffset, topY + 6);
          ctx.stroke();
        }

        // Branches principales
        ctx.strokeStyle = "#2f2822";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(trunkX + leanOffset, topY + 14);
        ctx.lineTo(trunkX - 22, topY - 2);
        ctx.moveTo(trunkX + leanOffset, topY + 6);
        ctx.lineTo(trunkX + 20, topY - 12);
        ctx.moveTo(trunkX + leanOffset - 1, topY + 28);
        ctx.lineTo(trunkX - 18, topY + 8);
        ctx.moveTo(trunkX + leanOffset + 1, topY + 34);
        ctx.lineTo(trunkX + 16, topY + 14);
        ctx.stroke();

        // Rameaux secondaires fins
        ctx.strokeStyle = "rgba(28, 24, 20, 0.92)";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(trunkX - 21, topY - 1);
        ctx.lineTo(trunkX - 27, topY - 10);
        ctx.moveTo(trunkX + 19, topY - 11);
        ctx.lineTo(trunkX + 25, topY - 20);
        ctx.moveTo(trunkX - 18, topY + 8);
        ctx.lineTo(trunkX - 24, topY + 2);
        ctx.moveTo(trunkX + 16, topY + 14);
        ctx.lineTo(trunkX + 23, topY + 7);
        ctx.stroke();
      }

      // Cratères d'obus
      for (const crater of this.scenery.craters) {
        ctx.fillStyle = "rgba(36, 30, 26, 0.52)";
        ctx.beginPath();
        ctx.ellipse(crater.x, crater.y, crater.r, crater.r * 0.45, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = "rgba(108, 96, 80, 0.4)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(crater.x, crater.y, crater.r * 0.92, crater.r * 0.4, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Barbelés simplifiés (2 lignes)
      const wireY = this.groundY - 24;
      for (let i = 0; i < 2; i += 1) {
        const y = wireY + i * 18;
        ctx.strokeStyle = "rgba(74, 79, 80, 0.88)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(100, y);
        for (let x = 100; x <= this.width - 100; x += 24) {
          const wave = Math.sin((x + i * 13) * 0.07) * 3;
          ctx.lineTo(x, y + wave);
        }
        ctx.stroke();

        for (let x = 115; x <= this.width - 100; x += 44) {
          ctx.strokeStyle = "rgba(35, 36, 36, 0.8)";
          ctx.beginPath();
          ctx.moveTo(x - 3, y - 4);
          ctx.lineTo(x + 3, y + 4);
          ctx.moveTo(x + 3, y - 4);
          ctx.lineTo(x - 3, y + 4);
          ctx.stroke();
        }
      }

      // Colonnes de fumée lointaines animées légèrement
      const t = performance.now() * 0.001;
      for (const plume of this.scenery.smokeColumns) {
        const sway = Math.sin(t * 0.4 + plume.drift) * 6;
        for (let j = 0; j < 4; j += 1) {
          const alpha = 0.12 - j * 0.02;
          const size = plume.size + j * 8;
          const y = this.groundY - 120 - j * 20;
          ctx.fillStyle = `rgba(76, 74, 70, ${alpha})`;
          ctx.beginPath();
          ctx.arc(plume.x + sway + j * 2, y, size, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    drawEffects() {
      const ctx = this.ctx;
      for (const fx of this.effects) {
        if (fx.type === "smoke") {
          const k = fx.timer / fx.max;
          ctx.globalAlpha = Math.max(0.08, 0.55 * k);
          ctx.fillStyle = fx.color;
          ctx.beginPath();
          ctx.arc(fx.x, fx.y, 8 + (1 - k) * 14, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 1;
        } else if (fx.type === "marker") {
          const blink = Math.floor(fx.timer * 8) % 2 === 0;
          if (blink) {
            ctx.strokeStyle = "#ffd57d";
            ctx.beginPath();
            ctx.arc(fx.x, fx.y, 18, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
      }
    }

    draw() {
      this.drawTerrain();

      for (const unit of this.units) {
        unit.draw(this.ctx);
      }

      for (const p of this.projectiles) {
        p.draw(this.ctx);
      }

      this.drawEffects();
    }

    loop(now) {
      const dt = Math.min(0.033, (now - this.lastTime) * 0.001);
      this.lastTime = now;

      this.update(dt);
      this.draw();
      requestAnimationFrame(this.loop);
    }
  }

  const game = new Game();
  game.ui.updateHUD();
})();
