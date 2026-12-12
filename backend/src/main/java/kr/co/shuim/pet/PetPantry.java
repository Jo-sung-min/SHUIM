package kr.co.shuim.pet;

import java.util.List;
import kr.co.shuim.config.ApiException;

public final class PetPantry {
    private PetPantry() {}
    public record Food(String id, String name, int price, int xp) {}
    static final List<Food> MENU = List.of(
        new Food("riceball", "김 주먹밥", 3, 2),
        new Food("sweetpotato", "갓 구운 군고구마", 5, 3),
        new Food("soup", "단호박 수프", 7, 4),
        new Food("biscuit", "별 버터쿠키", 9, 5)
    );
    static Food food(String id) {
        return MENU.stream().filter(f -> f.id().equals(id)).findFirst()
            .orElseThrow(() -> ApiException.badRequest("가게에 있는 음식을 골라 주세요."));
    }
}
