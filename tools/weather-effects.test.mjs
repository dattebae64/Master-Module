import test from "node:test";
import assert from "node:assert/strict";
import {exposureSave, risks} from "../scripts/planar-effects/weather-rules.js";

test("Exposure takes equipment, edition, protection and rising heat DC into account", () => {
    const actor = {system:{traits:{}},items:[{system:{equipped:true,type:{value:"heavy"}}}]};
    const options = {exposed:true,blanket:true};
    const save = (id,edition="2024") => exposureSave(actor,options,id,2,edition);
    assert.deepEqual(save("heat"),{ability:"con",target:7,disadvantage:true,advantage:false});
    assert.equal(save("cold").advantage,true);
    assert.equal(save("cold","2014").advantage,false);
    options.water = options.warm = true;
    assert.equal(save("cold"),undefined);
    assert.equal(save("heat"),undefined);
    options.water = options.warm = false;
    actor.system.traits = {dr:{value:new Set(["fire"])},di:{value:new Set(["cold"])}};
    assert.equal(save("cold"),undefined);
    assert.equal(save("heat"),undefined);
});

test("Weather hooks are passive by default, respect GM approvals, scene exposure and hourly saves",async()=>{
    const values = {}, hooks = {};
    let accepted = false, rolls = 0, prompts = 0;
    const actor = {uuid:"Actor.1",name:"One",type:"character",system:{attributes:{exhaustion:0}},
        async rollSavingThrow(){ rolls++; return [{total:4}]; },
        async update(changes){this.system.attributes.exhaustion = changes["system.attributes.exhaustion"];}
    };
    const flag = {entries:[[actor.uuid,{exposed:true}]],start:0};
    const flags = {weatherExposure:flag};
    const scene = {id:"s",tokens:[{actor}],getFlag:(_,key)=>flags[key],
        setFlag:async(_,key,value)=>{ flags[key]=value; }};
    const weather = {temperature:-20,id:"snow",wind:{speed:3},precipitation:{intensity:1}};
    globalThis.foundry = {applications:{api:{ApplicationV2:class {},HandlebarsApplicationMixin:x=>x,
        DialogV2:{confirm:async()=>{ prompts++; return accepted; }}}},utils:{escapeHTML:x=>x}};
    globalThis.game = {system:{id:"dnd5e"},modules:new Map([["calendaria",{active:true}]]),
        settings:{register:(_,k,s)=>values[k]=s.default,registerMenu(){},get:(_,k)=>values[k]},
        user:{isGM:true,isActiveGM:true},time:{worldTime:0},scenes:{active:scene,viewed:scene},i18n:{localize:k=>k}};
    globalThis.CALENDARIA = {api:{getActiveZone:()=>({id:"z"}),getCalendarZones:()=>[{id:"z"}],
        getCurrentWeather:()=>weather,formatTemperature:()=>""}};
    globalThis.Hooks = {on:(key,handler)=>hooks[key]=handler};
    const {registerWeather} = await import("../scripts/planar-effects/weather.js");
    registerWeather();
    const tick = async hours=>{
        game.time.worldTime += hours*3600;
        hooks.updateWorldTime();
        await new Promise(resolve=>setImmediate(resolve));
    };
    const perception = ()=>{
        const config = {subject:actor,skill:"prc",rolls:[{}]};
        hooks["dnd5e.preRollSkillV2"](config);
        return config.disadvantage;
    };
    const attack = ()=>{
        const config = {subject:{actor,item:{type:"weapon"},actionType:"rwak"}};
        hooks["dnd5e.preRollAttackV2"](config);
        return config.disadvantage;
    };
    hooks.canvasReady();
    await tick(1);
    assert.equal(rolls,0);
    assert.equal(perception(),undefined);
    assert.equal(attack(),undefined);
    values.weatherMode_precipitation = "auto";
    assert.equal(perception(),true);
    flag.entries[0][1].exposed = false;
    assert.equal(perception(),undefined);
    flag.entries[0][1].exposed = true;
    values.weatherMode_wind = "confirm";
    assert.equal(attack(),undefined);
    flag.approved = ["wind"];
    flag.stamp = JSON.stringify(["s","z","snow",null,null,-20,3,1]);
    assert.equal(attack(),true);
    weather.wind.speed++;
    assert.equal(attack(),undefined);
    values.weatherMode_cold = "confirm";
    await tick(0);
    await tick(1);
    assert.equal(prompts,1);
    assert.equal(rolls,0);
    accepted = true;
    await tick(1);
    assert.equal(actor.system.attributes.exhaustion,1);
    values.weatherMode_cold = "auto";
    await tick(0);
    await tick(2);
    assert.equal(prompts,3);
    assert.equal(actor.system.attributes.exhaustion,3);
    // Exposure survives a reload, a roster edit and a declined day of travel.
    await tick(0.5);
    flag.entries.push(["Actor.2",{exposed:false}]);
    const reloaded = await import("../scripts/planar-effects/weather.js?reload");
    reloaded.registerWeather();
    values.weatherMode_cold = "auto";
    hooks.canvasReady();
    await tick(0.5);
    assert.equal(rolls,4);
    accepted = false;
    await tick(24);
    assert.equal(prompts,4);
    assert.equal(rolls,4);
    await tick(0);
    assert.equal(prompts,4);
    values.weatherMode_cold = "reference";
    await tick(3);
    assert.equal(rolls,4);
});

test("Weather Effects flags strong wind, heavy rain and extreme exposure", () => {
    assert.deepEqual(risks({temperature:-18,wind:{speed:3},precipitation:{intensity:1}}),["wind","precipitation","cold"]);
    assert.deepEqual(risks({temperature:38}),["heat"]);
    assert.deepEqual(risks({temperature:10,wind:{speed:2}}),[]);
});
