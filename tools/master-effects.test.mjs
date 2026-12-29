import test from "node:test";
import assert from "node:assert/strict";
import {dashboard} from "../scripts/planar-effects/dashboard.js";
import {sceneEffects,activeSettings,rollMode} from "../scripts/planar-effects/state.js";
import {weatherMode} from "../scripts/planar-effects/policy.js";
import {record,history,undoWeather} from "../scripts/planar-effects/history.js";

function fixture() {
    const actor = {uuid:"Actor.1",name:"One",type:"character",effects:[],_stats:{modifiedTime:1},
        system:{details:{alignment:"CE"},attributes:{exhaustion:1}},
        async update(changes) {this.system.attributes.exhaustion = changes["system.attributes.exhaustion"];}};
    const state = {};
    const scene = {id:"s", tokens:[{actor},{actor}], canUserModify:()=>true,
        getFlag:(_,key)=>key==="planarEffects"?state:undefined};
    const settings = {masterEffectsPolicy:{}};
    globalThis.game = {user:{isGM:true,isActiveGM:true},time:{worldTime:0},system:{id:"dnd5e"},
        scenes:{viewed:scene,active:scene},i18n:{localize:k=>k},modules:new Map(),
        settings:{get:(_,key)=>settings[key],set:async(_,key,value)=>settings[key]=value}};
    return {scene,state,settings,actor};
}

test("Overview never substitutes the general dissonance card, and counts a linked creature once",()=>{
    const {scene,state} = fixture();
    const overview = ()=>dashboard(scene,state,"overview");
    assert.equal(overview().opposed,undefined);
    assert.ok(!overview().tabs.some(t=>t.key==="weather"));
    Object.assign(state,{outerPlane:"bytopia",managed:true,mechanus:true});
    assert.equal(overview().opposed,undefined);
    assert.equal(sceneEffects(scene).mechanus,undefined);
    assert.equal(activeSettings(scene).physicalRules,false);
    delete state.managed;
    assert.equal(overview().opposed,"One");
    assert.equal(overview().recipients.count,1);
    state.dissonanceRules=false;
    assert.equal(overview().opposed,undefined);
    state.dissonanceRules=true;
    state.targetMode="only";
    assert.equal(overview().opposed,"");
    state.targetMode="all";
    state.outerPlane="material";
    assert.equal(overview().opposed,"");
});

test("Existing worlds retain their modes, overrides and approval revision govern new policy",()=>{
    const {scene,state,settings} = fixture();
    Object.assign(state,{outerPlane:"ysgard",heroicRest:true});
    settings.planarEffectsRollModes = {ysgard:"automatic"};
    settings.weatherMode_heat = "confirm";
    assert.equal(sceneEffects(scene).heroicRest,true);
    assert.equal(rollMode("ysgard"),"automatic");
    assert.equal(weatherMode("heat"),"confirm");
    settings.masterEffectsPolicy={base:"auto",planes:"reference",planes_ysgard:"confirm",revision:"one",
        weather:"confirm",weather_heat:"reference"};
    assert.equal(sceneEffects(scene).heroicRest,undefined);
    state.approval="one";
    assert.equal(sceneEffects(scene).heroicRest,true);
    assert.equal(rollMode("ysgard"),"manual");
    assert.equal(weatherMode("wind"),"confirm");
    assert.equal(weatherMode("heat"),"reference");
    settings.masterEffectsPolicy.revision="two";
    assert.equal(sceneEffects(scene).heroicRest,undefined);
    assert.equal(state.heroicRest,true);
});

test("History isolates scenes and refuses to undo exhaustion after another sheet edit",async()=>{
    const {scene,actor} = fixture();
    globalThis.foundry={utils:{randomID:()=>crypto.randomUUID()},applications:{api:{DialogV2:{confirm:async()=>true}}}};
    globalThis.ui={notifications:{warn:()=>{}}};
    await record(scene,actor,"exhausted","Heat",{level:1,modified:1});
    assert.deepEqual(history({id:"elsewhere"}),[]);
    actor._stats.modifiedTime=2;
    await undoWeather(scene,history(scene)[0].id);
    assert.equal(actor.system.attributes.exhaustion,1);
    await record(scene,actor,"exhausted","Heat",{level:1,modified:2});
    await undoWeather(scene,history(scene)[0].id);
    assert.equal(actor.system.attributes.exhaustion,0);
    assert.equal(history(scene)[0].kind,"undone");
});
