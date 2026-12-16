import {describe,expect,it} from 'vitest';
import {dispositionVisibility} from '../src/domain/disposition-visibility';

const base={requested:true,giverId:'director',recipientId:'drafter',decisionReceiverId:'general-manager',canDecide:false};
describe('disposition delivery to actual actors',()=>{
  it('shows a pending decision only to the official To and no task in inbox',()=>{
    const pending={...base,decision:null,canDecide:true};
    expect(dispositionVisibility(pending,'director')).toMatchObject({pending:true,inbox:false,outbox:false});
    expect(dispositionVisibility(pending,'drafter')).toMatchObject({pending:false,inbox:false,outbox:false});
  });
  for(const decision of ['APPROVED','REJECTED']){
    it('keeps '+decision+' in actual decision maker outbox and official sender inbox',()=>{
      const d={...base,decision};
      expect(dispositionVisibility(d,'director')).toMatchObject({outbox:true,inbox:false});
      expect(dispositionVisibility(d,'general-manager')).toMatchObject({inbox:true,outbox:false});
      expect(dispositionVisibility(d,'drafter')).toMatchObject({inbox:false,outbox:false});
    });
  }
  it('routes FOLLOW_UP to immediate assignee without treating drafter as task recipient',()=>{
    const d={...base,decision:'FOLLOW_UP',recipientId:'general-manager'};
    expect(dispositionVisibility(d,'director').outbox).toBe(true);
    expect(dispositionVisibility(d,'general-manager').inbox).toBe(true);
    expect(dispositionVisibility(d,'drafter').inbox).toBe(false);
  });
  it('routes submitted result back to task giver and into assignee outbox',()=>{
    const d={requested:false,giverId:'senior-manager',recipientId:'staff',canDecide:false,hasSubmittedResult:true,resultSentByViewer:true};
    expect(dispositionVisibility(d,'senior-manager').inbox).toBe(true);
    expect(dispositionVisibility(d,'staff').outbox).toBe(true);
  });
  it('delivers an accepted follow-up result to the official sender without making them a task assignee',()=>{
    const d={...base,decision:'FOLLOW_UP',recipientId:'general-manager',completed:true};
    expect(dispositionVisibility(d,'general-manager').inbox).toBe(true);
    expect(dispositionVisibility(d,'drafter').inbox).toBe(false);
  });
  it('excludes unrelated roles',()=>{
    expect(dispositionVisibility({...base,decision:'REJECTED'},'accounting-staff')).toMatchObject({pending:false,inbox:false,outbox:false});
  });
});
