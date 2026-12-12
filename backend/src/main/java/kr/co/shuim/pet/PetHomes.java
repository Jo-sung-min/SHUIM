package kr.co.shuim.pet;

import java.util.List;
import kr.co.shuim.config.ApiException;

public final class PetHomes {
    private PetHomes() {}
    static final int STARTER_ROOM = 11;
    public record Home(int id, String name, int level, int cost, boolean available) {}
    public static final List<Home> ALL = List.of(
        new Home(0, "기차 침대칸", 1, 0, true), new Home(1, "다락방", 3, 60, true),
        new Home(2, "창가 침대방", 5, 150, true), new Home(3, "이불 요새", 8, 270, false),
        new Home(4, "캠핑카", 12, 450, false), new Home(5, "숲속 오두막", 18, 750, false),
        new Home(6, "유리 온실", 25, 1200, false), new Home(7, "책방 창가", 35, 1800, false),
        new Home(8, "관람차 칸", 50, 2700, false),
        new Home(9, "물안개 굴", 1, 35, true), new Home(10, "구름잠 굴", 1, 35, true),
        new Home(STARTER_ROOM, "작은 단칸방", 1, 0, true));
    static boolean isHideaway(int id) { return id == 9 || id == 10; }
    static List<Home> offers(List<Integer> owned) {
        boolean firstHideaway = owned.stream().noneMatch(PetHomes::isHideaway);
        return ALL.stream()
            .filter(home -> home.id() != STARTER_ROOM || owned.contains(STARTER_ROOM))
            .map(home -> firstHideaway && isHideaway(home.id())
                ? new Home(home.id(), home.name(), home.level(), 0, home.available()) : home).toList();
    }
    public static Home check(int id, int level, int points, List<Integer> owned) {
        var home = offers(owned).stream().filter(offered -> offered.id() == id).findFirst()
            .orElseThrow(() -> ApiException.badRequest("공간을 확인해 주세요."));
        if (!home.available()) throw ApiException.badRequest("아직 준비 중인 공간이에요.");
        if (id == 0 || owned.contains(id)) return home;
        if (!isHideaway(id) && id > 1 && !owned.contains(id - 1)) throw ApiException.badRequest("이전 공간부터 만나 주세요.");
        if (level < home.level()) throw ApiException.badRequest("아직 레벨이 부족해요.");
        if (points < home.cost()) throw ApiException.badRequest("방문포인트가 부족해요.");
        return home;
    }
}
