import React from 'react';

interface RulebookModalProps {
  onClose: () => void;
}

export const RulebookModal: React.FC<RulebookModalProps> = ({ onClose }) => {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        style={{ maxWidth: '680px' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-head">
          <strong>📘 안드로메다의 엣지 (Andromeda&apos;s Edge) 1분 핵심 규칙</strong>
          <button onClick={onClose} className="mini-action-btn">
            닫기 ✕
          </button>
        </div>
        <div className="rulebook-body">
          <div className="rule-block">
            <h4>1. 내 턴에는 딱 2가지 중 하나만 고릅니다</h4>
            <ul>
              <li>
                <strong>🚀 우주선 출격 (Launch)</strong>: 격납고의 우주선 1척을 성계 헥스에 배치하고 그 구역의 행동(행성 자원+위성 / 연맹 기지 / 성운)을 실행합니다.
              </li>
              <li>
                <strong>🔋 정거장 귀환 (Return to Station)</strong>: 출격했던 모든 함선과 수리 바지선 함선을 회수해 수리하고, 정거장 모듈 엔진을 활성화해 자원·트랙·승점을 대량으로 얻습니다.
              </li>
            </ul>
          </div>

          <div className="rule-block">
            <h4>2. 4종 우주선 성능</h4>
            <ul>
              <li><strong>수송선</strong>(무장 1 · 사거리 1): 행성에 <strong>개발 건물</strong>을 지을 수 있습니다.</li>
              <li><strong>전투기</strong>(무장 2 · 사거리 2): 적/약탈자가 점유한 구역으로도 첫 출격 돌격이 가능합니다.</li>
              <li><strong>과학선</strong>(무장 2 · 사거리 2): 일반 함선이 못 들어가는 <strong>성운</strong>에 진입해 에너지와 전술 카드를 얻습니다.</li>
              <li><strong>대형 순양함</strong>(무장 3 · 사거리 1): 에너지 1 소모 시 보드 전 구역 워프 + 전투 방어막 보유!</li>
            </ul>
          </div>

          <div className="rule-block">
            <h4>3. 전투와 타겟팅 (Targeting)</h4>
            <ul>
              <li>배치한 구역에 상대 함선·약탈자가 있거나 인접 약탈자가 요격하면 즉시 교전이 일어납니다.</li>
              <li><strong>내 참여 함선 수 = 타겟팅 최저 값</strong>! 그보다 낮게 나온 주사위는 <strong>자동으로 재굴림</strong>되므로 함대를 뭉칠수록 강력합니다.</li>
              <li>전투 승리 시 최고 주사위 대결로 <strong>우월 트랙 +1</strong> 및 약탈자 처치 보상을 얻습니다.</li>
            </ul>
          </div>

          <div className="rule-block">
            <h4>4. 5대 진척 트랙 & 유니티 솔로 모드</h4>
            <ul>
              <li><strong>과학·산업·상업·문명·우월</strong> 트랙을 올릴수록 즉시 보상과 사건 중반 점수, 그리고 게임 종료 시 <strong>개발 건물당 최대 7배수 승점</strong>을 획득합니다!</li>
              <li><strong>솔로 모드</strong>에서는 플레이어 턴마다 <strong>유니티(Unity)</strong> 오토마가 액션 카드로 명령 휠을 돌리며 탐사선 이동·함대 출격·트랙 경쟁을 펼칩니다.</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
};
